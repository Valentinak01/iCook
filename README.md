# iCook – Digitales Rezeptbuch (Frontend-Prototyp)

React-Umsetzung des App-Konzepts „Digitales Rezeptbuch“. Reines Frontend: **kein Backend, keine Datenbank, keine Anmeldung**.
Alle Daten werden lokal im Browser gespeichert (`localStorage`).

## Sofort ansehen (ohne Installation)

`iCook-Vorschau.html` doppelklicken. React wird dabei aus dem Internet (CDN) geladen.

## Als React-Projekt starten

Voraussetzung: [Node.js](https://nodejs.org) (LTS, ab Version 18).

```bash
npm install
npm run dev      # Entwicklungsserver: http://localhost:5173
npm run build    # Produktions-Build nach dist/
```

Nach Änderungen im Code die Vorschau-Datei neu erzeugen: `python build-standalone.py`

## Funktionen

| Bereich | Umsetzung |
|---|---|
| Startseite | Begrüßung „Was kochen wir heute?“, Suche, Kategorie-Chips, Zuletzt gekocht, Favoriten, Neu hinzugefügt, „Überrasch mich“ |
| Alle Rezepte | Karten- oder Listenansicht, Suche nach Titel/Beschreibung/Kategorie, Zutatensuche („Ich habe …“), Filter nach Kategorien, Zeit, Schwierigkeit, Favoriten, Sortierung |
| Kategorien | Erstellen, umbenennen, Symbol und Farbe wählen, sortieren, löschen; Gruppen (Herkunft, Mahlzeit, …) |
| Rezept anlegen/bearbeiten | Abschnitte 1–6, Pflichtfeld Titel, Foto-Upload (wird verkleinert), Zutaten mit Menge/Einheit, Schritte sortierbar, Text-Import für Zutaten und Schritte, Spracheingabe per Mikrofon (Chrome, Edge, Safari), Allergene, Hinweis auf ähnliche Titel, Warnung bei ungespeicherten Änderungen |
| Detailseite | Großes Bild, Favorit, Tags, Kurzinfos, Portionsrechner mit Einheiten-Umrechnung, Zutaten abhaken, Schritte abhaken, Notizen, Bewertung, eigene Erfahrungen, Bearbeiten/Duplizieren/Teilen/Löschen |
| Kochmodus | Großer Text, Schritt für Schritt (auch per Pfeiltasten), Zutaten einblendbar, Bildschirm bleibt aktiv (Wake Lock) |
| Einkaufsliste | Rezepte mit Portionen hinzufügen, gleiche Zutaten werden zusammengeführt, manuelle Einträge, abhaken |
| Einstellungen | Farbschema (Olivgrün oder Burgundy, jeweils mit Schwarz), Standardansicht, Einheiten-Umrechnung, JSON-Backup exportieren/importieren, Beispieldaten zurücksetzen |

## Projektstruktur

```
src/
  App.jsx                 Routing (Hash-Router) und Akzentfarbe
  store.jsx               Zentraler Zustand + localStorage
  router.jsx              Minimaler Hash-Router
  utils.js                Mengen, Umrechnung, Bilder, Parser
  data/sampleData.js      Startkategorien und Beispielrezepte
  components/             Layout, Icons, Rezeptkarte, Dialoge
  pages/                  Seiten (Start, Rezepte, Detail, Formular, …)
  styles.css              Dark-Mode-Design
```

## Gemeinsames Rezeptbuch (Online-Datenbank)

Ohne Einrichtung speichert iCook alles nur im jeweiligen Browser. Mit einer kostenlosen
[Supabase](https://supabase.com)-Datenbank gibt es Konten: Rezepte erstellen nur Angemeldete, ändern und löschen
nur die eigenen, und sehen können sie nur die Ersteller:in und bestätigte Follower. Favoriten, Einkaufsliste und
Einstellungen bleiben persönlich im Browser.

1. Auf supabase.com ein kostenloses Konto und ein Projekt anlegen (Region z. B. *Frankfurt*).
2. Im Dashboard **SQL Editor** öffnen, den Inhalt von `supabase/schema.sql` einfügen und **Run** klicken.
3. Unter **Project Settings → API** die *Project URL* und den *anon public* Key kopieren und in
   `src/config.js` eintragen. **Niemals** den `service_role`-Key verwenden.
4. Committen und pushen – GitHub Pages veröffentlicht die neue Version automatisch.
5. Eigene Rezepte aus dem Browser lassen sich angemeldet unter **Einstellungen → Speicherort → Hochladen** übertragen.
6. Für Konten, Profile und Nutzersuche zusätzlich `supabase/profiles.sql` und danach `supabase/follows.sql`
   im **SQL Editor** ausführen und unter
   **Authentication → URL Configuration** die Adresse der App als *Site URL* und als *Redirect URL* (mit `/**` am Ende,
   außerdem `http://localhost:5173/**`) eintragen.

### Konten und Profile

- Registrierung mit Anzeigename, E-Mail und Passwort (Passwörter speichert nur Supabase, gehasht mit bcrypt).
- Jedes Konto hat ein öffentliches Profil (`#/profil/<id>`) mit Anzeigename, optionalem Profilbild und kurzer Beschreibung,
  bearbeitbar unter `#/profil/bearbeiten`. Die E-Mail-Adresse ist für andere nicht sichtbar.
- Rezepte, die angemeldet erstellt werden, bekommen ihre Ersteller:in; das setzt die Datenbank selbst und es lässt sich
  nicht nachträglich ändern. Ältere oder ohne Anmeldung angelegte Rezepte haben keine Angabe.
- Unter **Köche finden** (`#/koeche`) lassen sich andere nach ihrem Namen suchen.
- **Folgen mit Bestätigung:** Folgeanfrage senden, die andere Person nimmt an oder lehnt ab. Erst danach sind ihre
  Rezepte sichtbar. Entfolgen und Follower entfernen jederzeit. Im eigenen Profil: offene Anfragen, Follower, Ich folge.
- Rezepte ohne Ersteller:in (z. B. die Beispielrezepte) sind für alle sichtbar, aber von niemandem änderbar.

Hinweise: Kategorien sind weiterhin gemeinsam für alle bearbeitbar.
Kostenlose Supabase-Projekte pausieren nach etwa einer Woche ohne Nutzung und lassen sich im Dashboard wieder starten.

## Grenzen des Prototyps

- Ohne Online-Datenbank liegen die Daten nur im jeweiligen Browser (siehe oben).
- Mit Online-Datenbank gilt: Wer zuletzt speichert, gewinnt – gleichzeitiges Bearbeiten desselben Rezepts überschreibt sich.
- Der Speicherplatz im Browser ist begrenzt (ca. 5 MB). Fotos werden deshalb verkleinert.
