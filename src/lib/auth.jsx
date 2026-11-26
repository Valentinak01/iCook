import { createContext, useContext, useEffect, useState } from 'react';
import { supabaseClient } from './supabase.js';
import { useStore } from '../store.jsx';
import { navigate } from '../router.jsx';

// Konten über Supabase Auth: Passwörter werden nur dort gespeichert (gehasht mit bcrypt),
// die App sieht sie nie. Die Sitzung liegt im Browser und wird automatisch verlängert.
const AuthContext = createContext(null);

// Rückmeldungen von Supabase in verständliches Deutsch übersetzen
export function authErrorMessage(error) {
  const m = (error?.message || '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-Mail oder Passwort ist falsch.';
  if (m.includes('email not confirmed')) return 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Bestätigungs-Mail.';
  if (m.includes('already registered')) return 'Für diese E-Mail-Adresse gibt es schon ein Konto. Melde dich stattdessen an.';
  if (m.includes('rate limit') || error?.status === 429) return 'Zu viele Versuche – bitte warte ein paar Minuten.';
  if (m.includes('password')) return 'Das Passwort ist zu schwach – mindestens 8 Zeichen, am besten mit Zahlen und Sonderzeichen.';
  if (m.includes('email') && (m.includes('invalid') || m.includes('valid'))) return 'Diese E-Mail-Adresse ist ungültig.';
  if (m.includes('fetch') || m.includes('network')) return 'Keine Verbindung – bitte Internet prüfen.';
  return 'Das hat nicht geklappt – bitte erneut versuchen.';
}

// Ziel der Links in Bestätigungs-Mails: dieselbe Adresse, unter der die App gerade läuft
const appUrl = () => `${window.location.origin}${window.location.pathname}`;

export function AuthProvider({ children }) {
  const { toast, setCurrentUser } = useStore();
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!supabaseClient);
  const userId = session?.user?.id ?? null;

  useEffect(() => setCurrentUser(userId), [userId]);

  useEffect(() => {
    if (!supabaseClient) return undefined;
    // Kommt die App über den Link aus einer Bestätigungs-Mail? Supabase hängt die Angaben hinter das # an.
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const fromMail = params.has('access_token') || params.has('error');

    supabaseClient.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
      if (!fromMail) return;
      if (params.has('error')) {
        toast(params.get('error_code') === 'otp_expired'
          ? 'Der Bestätigungslink ist abgelaufen – bitte fordere einen neuen an.'
          : 'Der Link funktioniert nicht – bitte erneut versuchen.', 'error');
      } else if (data.session) {
        toast('E-Mail bestätigt – willkommen bei iCook!');
      }
      navigate(data.session ? '/konto' : '/anmelden', { replace: true });
    });

    const { data: listener } = supabaseClient.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => listener.subscription.unsubscribe();
  }, []);

  // Der Anzeigename wird mitgeschickt; die Datenbank legt daraus das öffentliche Profil an
  const signUp = async (email, password, displayName) => {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: appUrl(), data: { display_name: displayName } },
    });
    if (error) throw error;
    // Für eine schon registrierte Adresse meldet Supabase aus Datenschutzgründen keinen Fehler,
    // liefert aber einen Nutzer ohne Identität zurück
    if (data.user && data.user.identities?.length === 0) throw new Error('User already registered');
    return { needsConfirmation: !data.session };
  };

  const signIn = async (email, password) => {
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  // Lokal abmelden klappt auch ohne Verbindung; andere Geräte bleiben angemeldet
  const signOut = async () => {
    await supabaseClient.auth.signOut({ scope: 'local' });
    setSession(null);
  };

  const resendConfirmation = async (email) => {
    const { error } = await supabaseClient.auth.resend({ type: 'signup', email, options: { emailRedirectTo: appUrl() } });
    if (error) throw error;
  };

  const value = {
    available: !!supabaseClient,
    ready,
    session,
    user: session?.user ?? null,
    signUp, signIn, signOut, resendConfirmation,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

// Wer darf was? Ohne Online-Datenbank gibt es keine Konten – dann ist alles erlaubt.
export function usePermissions() {
  const { user } = useAuth();
  const online = !!supabaseClient;
  return {
    canCreate: !online || !!user,
    canEdit: (recipe) => !online || (!!user && !!recipe?.ownerId && recipe.ownerId === user.id),
  };
}
