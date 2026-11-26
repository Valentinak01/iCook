import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { EmptyState, LoadingState } from '../components/ui.jsx';
import { lastPathOutside, navigate } from '../router.jsx';
import { useStore } from '../store.jsx';
import { authErrorMessage, useAuth } from '../lib/auth.jsx';
import { PROFILE_NAME_MAX, PROFILE_NAME_MIN } from '../lib/profiles.jsx';

const MIN_PASSWORD = 8;
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

function PasswordInput({ value, onChange, autoComplete, label, invalid }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="field">
      <span className="label">{label}</span>
      <span className="password-field">
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          aria-invalid={invalid}
        />
        <button type="button" className="icon-btn sm" onClick={() => setVisible((v) => !v)} aria-label={visible ? 'Passwort verbergen' : 'Passwort anzeigen'}>
          <Icon name={visible ? 'eyeOff' : 'eye'} size={17} />
        </button>
      </span>
    </label>
  );
}

export default function AuthPage({ query }) {
  const { available, ready, user, signIn, signUp, resendConfirmation } = useAuth();
  const { toast } = useStore();
  const [mode, setMode] = useState(query.get('modus') === 'registrieren' ? 'register' : 'login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState(null); // { field?, text, resend? }
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState('');

  // Wer schon angemeldet ist, kommt zurück dorthin, wo er herkam
  useEffect(() => {
    if (ready && user) navigate(lastPathOutside('/anmelden', '/'), { replace: true });
  }, [ready, user]);

  if (!available) {
    return (
      <div className="page">
        <EmptyState icon="user" title="Anmeldung nicht verfügbar" text="Für Benutzerkonten wird die Online-Datenbank benötigt (siehe README)." />
      </div>
    );
  }
  if (!ready) return <div className="page"><LoadingState text="Einen Moment …" /></div>;

  const switchMode = (next) => {
    setMode(next);
    setError(null);
    setPassword('');
    setPassword2('');
  };

  const validate = () => {
    if (mode === 'register' && displayName.trim().length < PROFILE_NAME_MIN) {
      return { field: 'name', text: `Bitte gib einen Anzeigenamen mit mindestens ${PROFILE_NAME_MIN} Zeichen ein.` };
    }
    if (!isEmail(email.trim())) return { field: 'email', text: 'Bitte gib eine gültige E-Mail-Adresse ein.' };
    if (!password) return { field: 'password', text: 'Bitte gib dein Passwort ein.' };
    if (mode === 'register') {
      if (password.length < MIN_PASSWORD) return { field: 'password', text: `Das Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.` };
      if (password !== password2) return { field: 'password2', text: 'Die Passwörter stimmen nicht überein.' };
    }
    return null;
  };

  const submit = async (e) => {
    e.preventDefault();
    const problem = validate();
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn(email.trim(), password);
        toast('Willkommen zurück!');
      } else {
        const { needsConfirmation } = await signUp(email.trim(), password, displayName.trim().replace(/\s+/g, ' '));
        if (needsConfirmation) setSentTo(email.trim());
        else toast('Konto erstellt – willkommen bei iCook!');
      }
    } catch (err) {
      const text = authErrorMessage(err);
      setError({ text, resend: /email not confirmed/i.test(err?.message || '') });
    }
    setBusy(false);
  };

  const resend = async (address) => {
    setBusy(true);
    try {
      await resendConfirmation(address);
      toast('Bestätigungs-Mail erneut gesendet');
    } catch (err) {
      toast(authErrorMessage(err), 'error');
    }
    setBusy(false);
  };

  if (sentTo) {
    return (
      <div className="page auth-page">
        <section className="card auth-card">
          <div className="auth-head">
            <span className="auth-icon"><Icon name="mail" size={24} /></span>
            <h1>Fast geschafft!</h1>
            <p className="muted">
              Wir haben dir eine E-Mail an <strong className="auth-email">{sentTo}</strong> geschickt.
              Klicke auf den Link darin, um dein Konto zu bestätigen.
            </p>
          </div>
          <p className="muted small center">Keine Mail bekommen? Schau auch im Spam-Ordner nach.</p>
          <button className="btn btn-outline btn-block" onClick={() => resend(sentTo)} disabled={busy}>
            <Icon name="refresh" size={16} /> E-Mail erneut senden
          </button>
          <button className="btn btn-ghost btn-block" onClick={() => { setSentTo(''); switchMode('login'); }}>
            Zur Anmeldung
          </button>
        </section>
      </div>
    );
  }

  const register = mode === 'register';

  return (
    <div className="page auth-page">
      <section className="card auth-card">
        <div className="auth-head">
          <span className="auth-icon"><Icon name="chef" size={24} /></span>
          <h1>{register ? 'Konto erstellen' : 'Willkommen zurück'}</h1>
          <p className="muted">{register ? 'Registriere dich mit E-Mail und Passwort.' : 'Melde dich mit deiner E-Mail-Adresse an.'}</p>
        </div>

        <div className="segmented auth-tabs" role="tablist" aria-label="Anmelden oder registrieren">
          <button type="button" role="tab" aria-selected={!register} className={!register ? 'active' : ''} onClick={() => switchMode('login')}>Anmelden</button>
          <button type="button" role="tab" aria-selected={register} className={register ? 'active' : ''} onClick={() => switchMode('register')}>Registrieren</button>
        </div>

        <form className="form-stack" onSubmit={submit} noValidate>
          {register && (
            <label className="field">
              <span className="label">Anzeigename</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={PROFILE_NAME_MAX}
                autoComplete="nickname"
                placeholder="So sehen dich andere, z. B. Pasta-Paula"
                aria-invalid={error?.field === 'name'}
              />
            </label>
          )}
          <label className="field">
            <span className="label">E-Mail</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="name@beispiel.de"
              aria-invalid={error?.field === 'email'}
              autoFocus
            />
          </label>
          <PasswordInput
            label={register ? `Passwort (mind. ${MIN_PASSWORD} Zeichen)` : 'Passwort'}
            value={password}
            onChange={setPassword}
            autoComplete={register ? 'new-password' : 'current-password'}
            invalid={error?.field === 'password'}
          />
          {register && (
            <PasswordInput
              label="Passwort wiederholen"
              value={password2}
              onChange={setPassword2}
              autoComplete="new-password"
              invalid={error?.field === 'password2'}
            />
          )}

          {error && (
            <div className="form-error" role="alert">
              <Icon name="alert" size={16} />
              <span>
                {error.text}
                {error.resend && (
                  <> <button type="button" className="link-btn" onClick={() => resend(email.trim())} disabled={busy}>Mail erneut senden</button></>
                )}
              </span>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? 'Einen Moment …' : register ? 'Konto erstellen' : 'Anmelden'}
          </button>
        </form>

        <p className="muted small auth-switch">
          {register ? 'Schon ein Konto?' : 'Noch kein Konto?'}{' '}
          <button type="button" className="link-btn" onClick={() => switchMode(register ? 'login' : 'register')}>
            {register ? 'Anmelden' : 'Jetzt registrieren'}
          </button>
        </p>
      </section>
    </div>
  );
}
