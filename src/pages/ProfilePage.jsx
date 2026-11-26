import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import RecipeCard from '../components/RecipeCard.jsx';
import { Avatar, ConfirmDialog, EmptyState, LoadingState } from '../components/ui.jsx';
import { Link } from '../router.jsx';
import { useStore } from '../store.jsx';
import { useAuth } from '../lib/auth.jsx';
import { ProfilesSetupNotice, useProfiles } from '../lib/profiles.jsx';

const monthYear = (iso) => (iso ? new Date(iso).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : '–');

// Eine Person in den Listen (Anfragen, Follower, Ich folge)
function PersonRow({ id, note, children }) {
  const { byId } = useProfiles();
  const p = byId[id];
  return (
    <li className="person-row">
      <Link to={`/profil/${id}`} className="person-link">
        <Avatar profile={p} size={44} />
        <span className="person-text">
          <strong>{p?.display_name || 'Unbekannt'}</strong>
          {note && <span className="muted small">{note}</span>}
        </span>
      </Link>
      <div className="person-actions">{children}</div>
    </li>
  );
}

// Eigenes Profil: offene Anfragen, Follower und Personen, denen man folgt
function FollowPanel({ ask, act }) {
  const { incoming, followers, following, outgoing } = useProfiles();
  // Solange nichts gewählt ist: offene Anfragen zuerst (sie werden erst nachgeladen)
  const [chosen, setTab] = useState(null);
  const tab = chosen ?? (incoming.length ? 'requests' : 'followers');
  const tabs = [
    { key: 'requests', label: 'Anfragen', count: incoming.length },
    { key: 'followers', label: 'Follower', count: followers.length },
    { key: 'following', label: 'Ich folge', count: following.length + outgoing.length },
  ];

  let list;
  if (tab === 'requests') {
    list = incoming.length ? incoming.map((f) => (
      <PersonRow key={f.follower_id} id={f.follower_id} note="möchte dir folgen">
        <button className="btn btn-primary btn-sm" onClick={() => act('accept', f.follower_id)}><Icon name="check" size={15} /> Annehmen</button>
        <button className="btn btn-ghost btn-sm" onClick={() => act('reject', f.follower_id)}>Ablehnen</button>
      </PersonRow>
    )) : null;
  } else if (tab === 'followers') {
    list = followers.length ? followers.map((f) => (
      <PersonRow key={f.follower_id} id={f.follower_id} note="sieht deine Rezepte">
        <button className="btn btn-ghost btn-sm" onClick={() => ask('removeFollower', f.follower_id)}>Entfernen</button>
      </PersonRow>
    )) : null;
  } else {
    const rows = [
      ...outgoing.map((f) => (
        <PersonRow key={f.following_id} id={f.following_id} note="Anfrage wartet auf Bestätigung">
          <button className="btn btn-ghost btn-sm" onClick={() => act('cancel', f.following_id)}>Zurückziehen</button>
        </PersonRow>
      )),
      ...following.map((f) => (
        <PersonRow key={f.following_id} id={f.following_id} note="du siehst die Rezepte">
          <button className="btn btn-ghost btn-sm" onClick={() => ask('unfollow', f.following_id)}>Entfolgen</button>
        </PersonRow>
      )),
    ];
    list = rows.length ? rows : null;
  }

  const empty = {
    requests: 'Keine offenen Anfragen. Wer dir folgen möchte, erscheint hier.',
    followers: 'Noch keine Follower. Nur bestätigte Follower sehen deine Rezepte.',
    following: 'Du folgst noch niemandem. Unter „Köche finden“ kannst du andere suchen.',
  }[tab];

  return (
    <section className="card follow-panel">
      <div className="segmented follow-tabs" role="tablist" aria-label="Community">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
            {t.label}
            <span className={`tab-count ${t.key === 'requests' && t.count ? 'hot' : ''}`}>{t.count}</span>
          </button>
        ))}
      </div>
      {list ? <ul className="person-list">{list}</ul> : (
        <p className="muted small follow-empty">
          {empty} {tab === 'following' && <Link to="/koeche" className="link-btn">Köche finden</Link>}
        </p>
      )}
    </section>
  );
}

// Folgen-Knopf auf fremden Profilen
function FollowButton({ out, onFollow, onCancel, onUnfollow }) {
  if (out === 'accepted') {
    return <button className="btn btn-outline" onClick={onUnfollow}><Icon name="check" size={16} /> Du folgst</button>;
  }
  if (out === 'pending') {
    return <button className="btn btn-outline" onClick={onCancel} title="Anfrage zurückziehen"><Icon name="clock" size={16} /> Angefragt</button>;
  }
  return <button className="btn btn-primary" onClick={onFollow}><Icon name="plus" size={16} /> Folgen</button>;
}

export default function ProfilePage({ id }) {
  const { recipes, loading, toast } = useStore();
  const { user } = useAuth();
  const profiles = useProfiles();
  const { available, setupMissing, followsMissing, byId, load, relation, canSeeRecipesOf, followers, following } = profiles;
  const [confirm, setConfirm] = useState(null); // { kind, id }
  const profile = byId[id];

  useEffect(() => { load([id]); }, [id, load]);

  const own = user?.id === id;
  const visible = canSeeRecipesOf(id);
  const created = useMemo(
    () => (visible ? recipes.filter((r) => r.ownerId === id).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) : []),
    [recipes, id, visible]
  );

  if (setupMissing) return <div className="page"><ProfilesSetupNotice /></div>;
  if (!available) {
    return <div className="page"><EmptyState icon="user" title="Profile nicht verfügbar" text="Für Profile wird die Online-Datenbank benötigt (siehe README)." /></div>;
  }
  if (profile === undefined) return <div className="page"><LoadingState text="Profil wird geladen …" /></div>;
  if (profile === null) {
    return (
      <div className="page">
        <EmptyState
          icon="user"
          title="Profil nicht gefunden"
          text="Dieses Profil gibt es nicht (mehr)."
          action={<Link to="/koeche" className="btn btn-primary"><Icon name="search" size={17} /> Köche finden</Link>}
        />
      </div>
    );
  }

  const nameOf = (pid) => byId[pid]?.display_name || 'Diese Person';
  const name = profile.display_name;
  const rel = own || !user ? { outgoing: null, incoming: null } : relation(id);

  // Aktionen mit passender Rückmeldung
  const ACTIONS = {
    follow: { run: profiles.requestFollow, done: (pid) => `Folgeanfrage an ${nameOf(pid)} gesendet` },
    cancel: { run: profiles.unfollow, done: () => 'Anfrage zurückgezogen' },
    unfollow: { run: profiles.unfollow, done: (pid) => `Du folgst ${nameOf(pid)} nicht mehr` },
    accept: { run: profiles.acceptFollower, done: (pid) => `${nameOf(pid)} folgt dir jetzt` },
    reject: { run: profiles.removeFollower, done: () => 'Anfrage abgelehnt' },
    removeFollower: { run: profiles.removeFollower, done: (pid) => `${nameOf(pid)} wurde als Follower entfernt` },
  };
  const act = async (kind, pid) => {
    try {
      await ACTIONS[kind].run(pid);
      toast(ACTIONS[kind].done(pid));
    } catch {
      toast('Das hat nicht geklappt – bitte erneut versuchen.', 'error');
    }
  };
  const ask = (kind, pid) => setConfirm({ kind, id: pid });
  const CONFIRMS = {
    unfollow: (pid) => ({ title: `${nameOf(pid)} entfolgen?`, message: `Du siehst die Rezepte von ${nameOf(pid)} dann nicht mehr. Zum erneuten Folgen ist wieder eine Bestätigung nötig.`, label: 'Entfolgen' }),
    removeFollower: (pid) => ({ title: 'Follower entfernen?', message: `${nameOf(pid)} sieht deine Rezepte dann nicht mehr. ${nameOf(pid)} wird darüber nicht benachrichtigt.`, label: 'Entfernen' }),
  };

  let recipeBody;
  if (visible) {
    recipeBody = loading ? <LoadingState /> : created.length ? (
      <div className="recipe-grid">{created.map((r) => <RecipeCard key={r.id} recipe={r} />)}</div>
    ) : (
      <EmptyState
        icon="book"
        title="Noch keine Rezepte"
        text={own ? 'Deine Rezepte erscheinen hier. Sehen können sie nur du und deine bestätigten Follower.' : `${name} hat noch keine Rezepte erstellt.`}
        action={own && <Link to="/neu" className="btn btn-primary"><Icon name="plus" size={17} /> Rezept hinzufügen</Link>}
      />
    );
  } else {
    recipeBody = (
      <EmptyState
        icon="lock"
        title="Diese Rezepte sind privat"
        text={!user
          ? `Melde dich an und folge ${name}, um die Rezepte zu sehen.`
          : rel.outgoing === 'pending'
            ? `Deine Anfrage wartet auf Bestätigung. Sobald ${name} sie annimmt, siehst du hier die Rezepte.`
            : `Folge ${name}, um die Rezepte zu sehen. ${name} muss deine Anfrage zuerst bestätigen.`}
        action={!user && <Link to="/anmelden" className="btn btn-primary"><Icon name="user" size={17} /> Anmelden</Link>}
      />
    );
  }

  const c = confirm && CONFIRMS[confirm.kind](confirm.id);

  return (
    <div className="page">
      {rel.incoming === 'pending' && (
        <div className="card follow-request-banner" role="status">
          <Avatar profile={profile} size={36} />
          <span><strong>{name}</strong> möchte dir folgen.</span>
          <div className="person-actions">
            <button className="btn btn-primary btn-sm" onClick={() => act('accept', id)}><Icon name="check" size={15} /> Annehmen</button>
            <button className="btn btn-ghost btn-sm" onClick={() => act('reject', id)}>Ablehnen</button>
          </div>
        </div>
      )}

      <section className="card profile-hero">
        <Avatar profile={profile} size={112} className="profile-avatar" />
        <div className="profile-info">
          <span className="eyebrow">{own ? 'Dein Profil' : 'Koch-Profil'}</span>
          <h1>{name}</h1>
          {profile.bio
            ? <p className="profile-bio">{profile.bio}</p>
            : own && <p className="muted">Noch keine Beschreibung – erzähl den anderen etwas über dich!</p>}
          <div className="profile-stats">
            {visible && <span><Icon name="book" size={15} /> {created.length} {created.length === 1 ? 'Rezept' : 'Rezepte'}</span>}
            {own && <span><Icon name="users" size={15} /> {followers.length} Follower</span>}
            {own && <span><Icon name="heart" size={15} /> folgt {following.length}</span>}
            <span><Icon name="user" size={15} /> Dabei seit {monthYear(profile.created_at)}</span>
            {rel.incoming === 'accepted' && <span className="follows-you">Folgt dir</span>}
          </div>
        </div>
        <div className="profile-actions">
          {own ? (
            <>
              <Link to="/profil/bearbeiten" className="btn btn-outline"><Icon name="edit" size={16} /> Profil bearbeiten</Link>
              <Link to="/konto" className="btn btn-ghost"><Icon name="settings" size={16} /> Konto</Link>
            </>
          ) : user && !followsMissing ? (
            <>
              <FollowButton
                out={rel.outgoing}
                onFollow={() => act('follow', id)}
                onCancel={() => act('cancel', id)}
                onUnfollow={() => ask('unfollow', id)}
              />
              {rel.incoming === 'accepted' && (
                <button className="btn btn-ghost btn-sm" onClick={() => ask('removeFollower', id)}>Als Follower entfernen</button>
              )}
            </>
          ) : null}
        </div>
      </section>

      {own && (followsMissing ? <ProfilesSetupNotice file="follows.sql" /> : <FollowPanel ask={ask} act={act} />)}

      <section className="section">
        <div className="section-head">
          <div>
            <h2>{own ? 'Deine Rezepte' : `Rezepte von ${name}`}</h2>
            {visible && <p className="section-sub">{own ? 'Sichtbar für dich und deine bestätigten Follower.' : `Du siehst sie, weil ${name} deine Anfrage bestätigt hat.`}</p>}
          </div>
        </div>
        {recipeBody}
      </section>

      {c && (
        <ConfirmDialog
          title={c.title}
          message={c.message}
          confirmLabel={c.label}
          onConfirm={() => { act(confirm.kind, confirm.id); setConfirm(null); }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
