import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import ImageFramer from '../components/ImageFramer.jsx';
import { Avatar, EmptyState, LoadingState, PageHeader } from '../components/ui.jsx';
import { Link, navigate } from '../router.jsx';
import { useStore } from '../store.jsx';
import { useAuth } from '../lib/auth.jsx';
import { PROFILE_BIO_MAX, PROFILE_NAME_MAX, PROFILE_NAME_MIN, ProfilesSetupNotice, useProfiles } from '../lib/profiles.jsx';
import { cropImage, resizeImage } from '../utils.js';

export default function ProfileEditPage() {
  const { toast } = useStore();
  const { available: authAvailable, ready, user } = useAuth();
  const { setupMissing, own, updateProfile } = useProfiles();
  const [form, setForm] = useState(null);
  const [framing, setFraming] = useState(null); // data:-URL des gewählten Fotos
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null); // { field?, text }
  const fileRef = useRef(null);

  // Formular einmal mit dem gespeicherten Profil füllen
  useEffect(() => {
    if (own && !form) setForm({ name: own.display_name, bio: own.bio || '', avatar: own.avatar_url || null });
  }, [own]);

  if (!authAvailable) {
    return <div className="page"><EmptyState icon="user" title="Profile nicht verfügbar" text="Für Profile wird die Online-Datenbank benötigt (siehe README)." /></div>;
  }
  if (!ready) return <div className="page"><LoadingState text="Einen Moment …" /></div>;
  if (!user) {
    return (
      <div className="page">
        <EmptyState
          icon="user"
          title="Du bist nicht angemeldet"
          text="Melde dich an, um dein Profil zu bearbeiten."
          action={<Link to="/anmelden" className="btn btn-primary"><Icon name="user" size={17} /> Anmelden</Link>}
        />
      </div>
    );
  }
  if (setupMissing) return <div className="page"><ProfilesSetupNotice /></div>;
  if (!form) return <div className="page"><LoadingState text="Profil wird geladen …" /></div>;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const onFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast('Bitte eine Bilddatei wählen', 'error');
    try {
      setFraming(await resizeImage(file, 1000));
    } catch {
      toast('Das Bild konnte nicht gelesen werden', 'error');
    }
  };

  const onFramed = async (frame) => {
    try {
      set({ avatar: await cropImage(framing, frame) });
    } catch {
      toast('Das Bild konnte nicht zugeschnitten werden', 'error');
    }
    setFraming(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    const name = form.name.trim().replace(/\s+/g, ' ');
    if (name.length < PROFILE_NAME_MIN) {
      return setError({ field: 'name', text: `Der Anzeigename braucht mindestens ${PROFILE_NAME_MIN} Zeichen.` });
    }
    setError(null);
    setBusy(true);
    try {
      await updateProfile({ displayName: name, bio: form.bio.trim(), avatar: form.avatar });
      toast('Profil gespeichert');
      navigate(`/profil/${user.id}`, { replace: true });
    } catch {
      setError({ text: 'Speichern fehlgeschlagen – bitte Verbindung prüfen und erneut versuchen.' });
      setBusy(false);
    }
  };

  return (
    <div className="page narrow">
      <PageHeader title="Profil bearbeiten" subtitle="So sehen dich andere Köche bei iCook." />

      <form className="card settings-card profile-form" onSubmit={submit} noValidate>
        <div className="avatar-field">
          <Avatar profile={{ display_name: form.name, avatar_url: form.avatar }} size={96} />
          <div className="avatar-field-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => fileRef.current.click()}>
              <Icon name="image" size={16} /> {form.avatar ? 'Foto ändern' : 'Profilbild wählen'}
            </button>
            {form.avatar && (
              <button type="button" className="btn btn-ghost btn-sm danger-text" onClick={() => set({ avatar: null })}>Entfernen</button>
            )}
            <span className="muted small">Optional · JPG, PNG oder WebP</span>
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
        </div>

        <label className="field">
          <span className="label">Anzeigename</span>
          <input
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            maxLength={PROFILE_NAME_MAX}
            placeholder="z. B. Pasta-Paula"
            aria-invalid={error?.field === 'name'}
            autoComplete="nickname"
          />
          <span className="muted small">Unter diesem Namen finden dich andere in der Suche.</span>
        </label>

        <label className="field">
          <span className="label">Über mich</span>
          <textarea
            value={form.bio}
            onChange={(e) => set({ bio: e.target.value })}
            maxLength={PROFILE_BIO_MAX}
            rows={3}
            placeholder="Was kochst du am liebsten?"
          />
          <span className="muted small char-count">{form.bio.length}/{PROFILE_BIO_MAX}</span>
        </label>

        {error && (
          <div className="form-error" role="alert">
            <Icon name="alert" size={16} />
            <span>{error.text}</span>
          </div>
        )}

        <div className="form-actions">
          <Link to={`/profil/${user.id}`} className="btn btn-ghost">Abbrechen</Link>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Icon name="check" size={17} /> {busy ? 'Wird gespeichert …' : 'Speichern'}
          </button>
        </div>
      </form>

      {framing && (
        <ImageFramer
          src={framing}
          aspect={1}
          round
          wide={false}
          title="Profilbild zuschneiden"
          onSave={onFramed}
          onCancel={() => setFraming(null)}
        />
      )}
    </div>
  );
}
