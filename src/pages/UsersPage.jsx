import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Avatar, EmptyState, LoadingState, PageHeader } from '../components/ui.jsx';
import { Link } from '../router.jsx';
import { useAuth } from '../lib/auth.jsx';
import { ProfilesSetupNotice, useProfiles } from '../lib/profiles.jsx';

// Andere Nutzer:innen anhand ihres Anzeigenamens finden
export default function UsersPage() {
  const { user } = useAuth();
  const { available, setupMissing, search, relation } = useProfiles();
  const [term, setTerm] = useState('');
  const [results, setResults] = useState(null);
  const [failed, setFailed] = useState(false);

  // Kurz warten, bis fertig getippt ist – nicht bei jedem Buchstaben eine Anfrage
  useEffect(() => {
    if (!available) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      search(term)
        .then((list) => { if (alive) { setResults(list); setFailed(false); } })
        .catch(() => { if (alive) setFailed(true); });
    }, term.trim() ? 250 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [term, available]);

  // Kurzinfo je Person: wie stehe ich zu ihr?
  const statusOf = (p) => {
    if (user?.id === p.id) return 'Das bist du';
    if (user) {
      const rel = relation(p.id);
      if (rel.incoming === 'pending') return 'Möchte dir folgen';
      if (rel.outgoing === 'accepted') return rel.incoming === 'accepted' ? 'Ihr folgt euch' : 'Du folgst';
      if (rel.outgoing === 'pending') return 'Angefragt';
      if (rel.incoming === 'accepted') return 'Folgt dir';
    }
    return `Dabei seit ${new Date(p.created_at).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}`;
  };

  if (setupMissing) return <div className="page"><ProfilesSetupNotice /></div>;
  if (!available) {
    return <div className="page"><EmptyState icon="users" title="Nutzersuche nicht verfügbar" text="Dafür wird die Online-Datenbank benötigt (siehe README)." /></div>;
  }

  const searching = term.trim();

  let body;
  if (failed) {
    body = <EmptyState icon="alert" title="Suche gerade nicht möglich" text="Bitte Verbindung prüfen und erneut versuchen." />;
  } else if (!results) {
    body = <LoadingState text="Köche werden gesucht …" />;
  } else if (!results.length) {
    body = searching
      ? <EmptyState icon="search" title="Niemand gefunden" text={`Niemand heißt „${searching}“ – versuch es mit einem anderen Namen.`} />
      : <EmptyState icon="users" title="Noch keine Mitglieder" text="Sobald sich jemand registriert, erscheint das Profil hier." />;
  } else {
    body = (
      <>
        <p className="muted small user-results-label">
          {searching ? `${results.length} Treffer` : 'Neu dabei'}
        </p>
        <ul className="user-grid">
          {results.map((p) => {
            return (
              <li key={p.id}>
                <Link to={`/profil/${p.id}`} className="user-card">
                  <Avatar profile={p} size={52} />
                  <span className="user-card-text">
                    <strong>{p.display_name}</strong>
                    <span className="muted small">{statusOf(p)}</span>
                  </span>
                  <Icon name="chevronRight" size={18} />
                </Link>
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <div className="page">
      <PageHeader title="Köche finden" subtitle="Entdecke andere Hobbyköche und ihre Rezepte." />
      <div className="search-bar big user-search">
        <Icon name="search" />
        <input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Nach Namen suchen …"
          aria-label="Nach Namen suchen"
          autoFocus
        />
        {term && (
          <button className="icon-btn sm" onClick={() => setTerm('')} aria-label="Suche leeren"><Icon name="x" size={16} /></button>
        )}
      </div>
      {body}
    </div>
  );
}
