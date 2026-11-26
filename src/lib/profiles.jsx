import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabaseClient } from './supabase.js';
import { useStore } from '../store.jsx';
import { useAuth } from './auth.jsx';
import { EmptyState } from '../components/ui.jsx';

// Öffentliche Profile (Anzeigename, Profilbild, Beschreibung) aus der Tabelle "profiles".
// Die E-Mail-Adresse gehört nicht dazu – sie bleibt privat bei Supabase Auth.
export const PROFILE_NAME_MIN = 2;
export const PROFILE_NAME_MAX = 40;
export const PROFILE_BIO_MAX = 200;
const AVATAR_BUCKET = 'avatars';
const PROFILE_FIELDS = 'id, display_name, bio, avatar_url, created_at';

const ProfilesContext = createContext(null);

// Fehlt eine Tabelle noch (SQL-Datei nicht ausgeführt)?
const isMissingSetup = (error, table = 'profiles') => {
  const m = error?.message || '';
  return error?.code === 'PGRST205' || error?.code === '42P01' || (m.includes(table) && /does not exist|schema cache/.test(m));
};
const FOLLOW_POLL_MS = 45000;

// Ersatzname für Konten ohne Profil – bewusst nicht aus der E-Mail-Adresse abgeleitet
const fallbackName = (user) =>
  (user.user_metadata?.display_name || '').trim().slice(0, PROFILE_NAME_MAX) || `Koch ${user.id.slice(0, 4)}`;

// %, _ und \ sind bei ILIKE Platzhalter und müssen maskiert werden
const likePattern = (term) => `%${term.replace(/[\\%_]/g, '\\$&')}%`;

async function uploadAvatar(dataUrl, userId) {
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await supabaseClient.storage.from(AVATAR_BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return supabaseClient.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
}

// ".../avatars/<id>/123.jpg" -> "<id>/123.jpg"
const avatarPath = (url) => (url && url.includes(`/${AVATAR_BUCKET}/`) ? url.split(`/${AVATAR_BUCKET}/`)[1] : null);

export function ProfilesProvider({ children }) {
  const { recipes, reloadShared } = useStore();
  const { user, ready } = useAuth();
  const uid = user?.id ?? null;
  // id -> Profil; null = gibt es nicht; fehlt der Eintrag = noch nicht geladen
  const [byId, setById] = useState({});
  const [setupMissing, setSetupMissing] = useState(false);
  const requested = useRef(new Set());

  const remember = useCallback((list, askedIds = []) => {
    setById((m) => {
      const next = { ...m };
      askedIds.forEach((id) => { next[id] = null; });
      list.forEach((p) => { next[p.id] = p; });
      return next;
    });
  }, []);

  const fail = (error) => {
    if (isMissingSetup(error)) setSetupMissing(true);
  };

  // Profile nachladen, die noch nicht angefragt wurden (gesammelt in einer Abfrage)
  const load = useCallback(async (ids) => {
    if (!supabaseClient) return;
    const missing = [...new Set(ids)].filter((id) => id && !requested.current.has(id));
    if (!missing.length) return;
    missing.forEach((id) => requested.current.add(id));
    const { data, error } = await supabaseClient.from('profiles').select(PROFILE_FIELDS).in('id', missing);
    if (error) {
      if (!isMissingSetup(error)) missing.forEach((id) => requested.current.delete(id));
      fail(error);
      return;
    }
    remember(data, missing);
  }, [remember]);

  // Ersteller:innen aller Rezepte
  useEffect(() => { load(recipes.map((r) => r.ownerId)); }, [recipes, load]);

  // Eigenes Profil laden – oder anlegen, falls das Konto noch keines hat
  useEffect(() => {
    if (!user || !supabaseClient) return undefined;
    let alive = true;
    requested.current.add(user.id);
    (async () => {
      const { data, error } = await supabaseClient.from('profiles').select(PROFILE_FIELDS).eq('id', user.id).maybeSingle();
      if (error) return fail(error);
      if (data) return alive && remember([data]);
      const { data: created, error: createError } = await supabaseClient
        .from('profiles')
        .insert({ id: user.id, display_name: fallbackName(user) })
        .select(PROFILE_FIELDS)
        .single();
      if (createError) return fail(createError);
      if (alive) remember([created]);
    })();
    return () => { alive = false; };
  }, [user?.id]);

  // Namens- und Bildänderungen anderer erscheinen live
  useEffect(() => {
    if (!supabaseClient) return undefined;
    const channel = supabaseClient
      .channel('icook-profiles')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (payload) => {
        if (payload.eventType === 'DELETE') setById((m) => ({ ...m, [payload.old.id]: null }));
        else remember([payload.new]);
      })
      .subscribe();
    return () => supabaseClient.removeChannel(channel);
  }, []);

  // Nach Namen suchen; ohne Suchbegriff die neuesten Mitglieder
  const search = async (term) => {
    const t = term.trim();
    let query = supabaseClient.from('profiles').select(PROFILE_FIELDS);
    query = t ? query.ilike('display_name', likePattern(t)).order('display_name') : query.order('created_at', { ascending: false });
    const { data, error } = await query.limit(30);
    if (error) {
      fail(error);
      throw error;
    }
    remember(data);
    return data;
  };

  // avatar: neue data:-URL, bisheriger Link oder null (entfernt)
  const updateProfile = async ({ displayName, bio, avatar }) => {
    const before = byId[user.id];
    const avatarUrl = avatar && avatar.startsWith('data:') ? await uploadAvatar(avatar, user.id) : avatar || null;
    const { data, error } = await supabaseClient
      .from('profiles')
      .upsert({ id: user.id, display_name: displayName, bio, avatar_url: avatarUrl, updated_at: new Date().toISOString() })
      .select(PROFILE_FIELDS)
      .single();
    if (error) {
      fail(error);
      throw error;
    }
    remember([data]);
    // Altes Bild aufräumen – schlägt das fehl, bleibt nur eine ungenutzte Datei liegen
    const oldPath = avatarPath(before?.avatar_url);
    if (oldPath && before.avatar_url !== avatarUrl) {
      supabaseClient.storage.from(AVATAR_BUCKET).remove([oldPath]).catch(() => {});
    }
    return data;
  };

  // ---------- Folgen ----------
  // Alle Folge-Beziehungen, an denen ich beteiligt bin (mehr gibt die Datenbank nicht heraus)
  const [follows, setFollows] = useState([]);
  const [followsReady, setFollowsReady] = useState(false);
  const [followsMissing, setFollowsMissing] = useState(false);

  const refreshFollows = useCallback(async () => {
    if (!supabaseClient || !uid) return;
    const { data, error } = await supabaseClient.from('follows').select('follower_id, following_id, status, created_at');
    if (error) {
      if (isMissingSetup(error, 'follows')) setFollowsMissing(true);
    } else {
      setFollows(data);
    }
    setFollowsReady(true);
  }, [uid]);

  // Bei Anmeldung laden, danach regelmäßig und beim Zurückkehren in den Tab nachsehen
  // (z. B. ob eine eigene Anfrage inzwischen angenommen wurde)
  useEffect(() => {
    setFollows([]);
    setFollowsReady(false);
    if (!uid || !supabaseClient) return undefined;
    refreshFollows();
    const timer = setInterval(refreshFollows, FOLLOW_POLL_MS);
    const onFocus = () => refreshFollows();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [uid, refreshFollows]);

  useEffect(() => { load(follows.flatMap((f) => [f.follower_id, f.following_id])); }, [follows, load]);

  const incoming = follows.filter((f) => f.following_id === uid && f.status === 'pending');
  const followers = follows.filter((f) => f.following_id === uid && f.status === 'accepted');
  const following = follows.filter((f) => f.follower_id === uid && f.status === 'accepted');
  const outgoing = follows.filter((f) => f.follower_id === uid && f.status === 'pending');

  // Beziehung zu einer anderen Person: ich -> sie (outgoing) und sie -> mich (incoming), je null | 'pending' | 'accepted'
  const relation = (otherId) => ({
    outgoing: follows.find((f) => f.follower_id === uid && f.following_id === otherId)?.status ?? null,
    incoming: follows.find((f) => f.following_id === uid && f.follower_id === otherId)?.status ?? null,
  });
  const canSeeRecipesOf = (otherId) => !!uid && (otherId === uid || relation(otherId).outgoing === 'accepted');

  // Sofort anzeigen, dann in der Datenbank speichern; bei Fehler zurückdrehen
  const changeFollow = async (optimistic, request) => {
    const before = follows;
    setFollows(optimistic(before));
    const { error } = await request();
    if (error) {
      setFollows(before);
      throw error;
    }
    refreshFollows();
  };
  const pair = (followerId, followingId) => (f) => f.follower_id === followerId && f.following_id === followingId;
  const followsTable = () => supabaseClient.from('follows');

  const requestFollow = (id) => changeFollow(
    (list) => [...list, { follower_id: uid, following_id: id, status: 'pending', created_at: new Date().toISOString() }],
    () => followsTable().insert({ follower_id: uid, following_id: id })
  );
  // Anfrage zurückziehen oder entfolgen
  const unfollow = (id) => changeFollow(
    (list) => list.filter((f) => !pair(uid, id)(f)),
    () => followsTable().delete().eq('follower_id', uid).eq('following_id', id)
  );
  const acceptFollower = (id) => changeFollow(
    (list) => list.map((f) => (pair(id, uid)(f) ? { ...f, status: 'accepted' } : f)),
    () => followsTable().update({ status: 'accepted', responded_at: new Date().toISOString() }).eq('follower_id', id).eq('following_id', uid)
  );
  // Anfrage ablehnen oder Follower entfernen
  const removeFollower = (id) => changeFollow(
    (list) => list.filter((f) => !pair(id, uid)(f)),
    () => followsTable().delete().eq('follower_id', id).eq('following_id', uid)
  );

  // Sichtbare Rezepte hängen an Anmeldung + bestätigtem Folgen: ändert sich das, neu laden
  const visibilityKey = !ready ? null
    : !uid ? 'anon'
    : !followsReady ? null
    : `${uid}:${following.map((f) => f.following_id).sort().join(',')}`;
  const lastVisibility = useRef(null);
  useEffect(() => {
    if (visibilityKey === null) return;
    if (lastVisibility.current !== null && lastVisibility.current !== visibilityKey) reloadShared();
    lastVisibility.current = visibilityKey;
  }, [visibilityKey]);

  const value = {
    available: !!supabaseClient && !setupMissing,
    setupMissing,
    byId,
    own: user ? byId[user.id] ?? null : null,
    load, search, updateProfile,
    followsReady, followsMissing, incoming, followers, following, outgoing,
    relation, canSeeRecipesOf, requestFollow, unfollow, acceptFollower, removeFollower, refreshFollows,
  };
  return <ProfilesContext.Provider value={value}>{children}</ProfilesContext.Provider>;
}

export function useProfiles() {
  return useContext(ProfilesContext);
}

export function ProfilesSetupNotice({ file = 'profiles.sql' }) {
  return (
    <EmptyState
      icon="info"
      title={file === 'follows.sql' ? 'Folgen ist noch nicht eingerichtet' : 'Profile sind noch nicht eingerichtet'}
      text={`Führe einmalig die Datei supabase/${file} im Supabase-Dashboard unter „SQL Editor“ aus.`}
    />
  );
}
