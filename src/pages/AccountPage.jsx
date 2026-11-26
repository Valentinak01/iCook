import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Avatar, EmptyState, LoadingState, PageHeader } from '../components/ui.jsx';
import { Link, navigate } from '../router.jsx';
import { useStore } from '../store.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useProfiles } from '../lib/profiles.jsx';

const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : '–';

export default function AccountPage() {
  const { available, ready, user, signOut } = useAuth();
  const { toast } = useStore();
  const { own, setupMissing } = useProfiles();
  const [busy, setBusy] = useState(false);

  if (!available) {
    return (
      <div className="page">
        <EmptyState icon="user" title="Konten nicht verfügbar" text="Für Benutzerkonten wird die Online-Datenbank benötigt (siehe README)." />
      </div>
    );
  }
  if (!ready) return <div className="page"><LoadingState text="Einen Moment …" /></div>;
  if (!user) {
    return (
      <div className="page">
        <EmptyState
          icon="user"
          title="Du bist nicht angemeldet"
          text="Melde dich an oder erstelle ein kostenloses Konto."
          action={<Link to="/anmelden" className="btn btn-primary"><Icon name="user" size={17} /> Anmelden</Link>}
        />
      </div>
    );
  }

  const logout = async () => {
    setBusy(true);
    await signOut();
    toast('Du bist abgemeldet');
    navigate('/', { replace: true });
  };

  return (
    <div className="page narrow">
      <PageHeader title="Mein Konto" subtitle="Deine Anmeldedaten bei iCook." />

      <section className="card settings-card">
        <div className="account-head">
          <Avatar profile={own || { display_name: user.email }} size={56} />
          <div className="account-who">
            {own && <p className="account-name">{own.display_name}</p>}
            <p className={own ? 'muted small account-email-sub' : 'account-email'}>{user.email}</p>
            <p className="muted small">Angemeldet mit E-Mail und Passwort · deine E-Mail-Adresse ist für andere nicht sichtbar</p>
          </div>
        </div>
        {own && (
          <div className="account-links">
            <Link to={`/profil/${user.id}`} className="btn btn-outline btn-sm"><Icon name="user" size={16} /> Mein Profil</Link>
            <Link to="/profil/bearbeiten" className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Profil bearbeiten</Link>
          </div>
        )}
        {setupMissing && (
          <p className="muted small"><Icon name="info" size={14} /> Profile sind in der Datenbank noch nicht eingerichtet (supabase/profiles.sql).</p>
        )}
        <dl className="account-facts">
          <div className="fact"><Icon name="user" /><dt className="fact-label">Mitglied seit</dt><dd>{formatDate(user.created_at)}</dd></div>
          <div className="fact"><Icon name="clock" /><dt className="fact-label">Letzte Anmeldung</dt><dd>{formatDate(user.last_sign_in_at)}</dd></div>
          <div className="fact"><Icon name="check" /><dt className="fact-label">E-Mail bestätigt</dt><dd>{user.email_confirmed_at ? 'Ja' : 'Nein'}</dd></div>
        </dl>
        <p className="muted small">
          Du bleibst auf diesem Gerät angemeldet, bis du dich abmeldest. Dein Passwort wird nur verschlüsselt (gehasht) bei
          unserem Datenbankanbieter gespeichert – niemand kann es einsehen.
        </p>
        <div>
          <button className="btn btn-outline" onClick={logout} disabled={busy}>
            <Icon name="logout" size={17} /> {busy ? 'Wird abgemeldet …' : 'Abmelden'}
          </button>
        </div>
      </section>
    </div>
  );
}
