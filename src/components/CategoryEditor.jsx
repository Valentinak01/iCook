import { useState } from 'react';
import Icon from './Icon.jsx';
import { Modal } from './ui.jsx';
import { CATEGORY_COLORS, CATEGORY_COLORS_DARK, COLOR_NAMES } from '../utils.js';
import { CATEGORY_GROUPS } from '../data/sampleData.js';
import { EMOJI_GROUPS } from '../data/emojis.js';
import { useStore } from '../store.jsx';

const CATEGORY_EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const CATEGORY_PRESET_COLORS = [...CATEGORY_COLORS, ...CATEGORY_COLORS_DARK];

// Letztes Emoji aus einer Eingabe – auch zusammengesetzte wie 🧑‍🍳 oder Flaggen 🇮🇹
function categoryEmojiFrom(text) {
  const parts = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter('de', { granularity: 'grapheme' }).segment(text)].map((p) => p.segment)
    : Array.from(text);
  for (let i = parts.length - 1; i >= 0; i--) if (CATEGORY_EMOJI_RE.test(parts[i])) return parts[i];
  return null;
}
const inEmojiGroups = (ic) => EMOJI_GROUPS.some((g) => g.emojis.includes(ic));

// Dialog zum Anlegen oder Bearbeiten einer Kategorie
export default function CategoryEditor({ category, onClose, onSaved }) {
  const { categories, addCategory, updateCategory, toast } = useStore();
  const [name, setName] = useState(category?.name || '');
  const [icon, setIcon] = useState(category?.icon || '🏷️');
  const [color, setColor] = useState(category?.color || CATEGORY_COLORS[0]);
  const [group, setGroup] = useState(category?.group || 'Eigene');
  const [error, setError] = useState('');
  const [tab, setTab] = useState(() => EMOJI_GROUPS.find((g) => g.emojis.includes(icon))?.id || EMOJI_GROUPS[0].id);
  const [custom, setCustom] = useState(() => (inEmojiGroups(icon) ? '' : icon));
  const emojiGroup = EMOJI_GROUPS.find((g) => g.id === tab) || EMOJI_GROUPS[0];
  const customColor = !CATEGORY_PRESET_COLORS.includes(color);

  // Eigenes Emoji über die Emoji-Tastatur des Geräts; Buchstaben werden ignoriert
  const onCustom = (e) => {
    const value = e.target.value;
    const emoji = categoryEmojiFrom(value);
    if (emoji) { setIcon(emoji); setCustom(emoji); } else if (!value.trim()) setCustom('');
  };
  const pickIcon = (ic) => { setIcon(ic); setCustom(''); };

  const swatch = (c) => (
    <button
      type="button"
      key={c}
      className={`swatch ${c === color ? 'active' : ''}`}
      style={{ background: c }}
      onClick={() => setColor(c)}
      aria-label={COLOR_NAMES[c] || c}
      title={COLOR_NAMES[c] || c}
    />
  );

  const groups = Array.from(new Set([...CATEGORY_GROUPS, ...categories.map((c) => c.group)]));

  const save = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = name.trim();
    if (!trimmed) return setError('Bitte gib einen Namen ein.');
    const clash = categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase() && c.id !== category?.id);
    if (clash) return setError('Eine Kategorie mit diesem Namen gibt es bereits.');
    if (category) {
      updateCategory(category.id, { name: trimmed, icon, color, group });
      toast('Kategorie gespeichert');
      onSaved?.(category.id);
    } else {
      const id = addCategory({ name: trimmed, icon, color, group });
      toast(`Kategorie „${trimmed}“ erstellt`);
      onSaved?.(id);
    }
    onClose();
  };

  return (
    <Modal
      title={category ? 'Kategorie bearbeiten' : 'Neue Kategorie'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
          <button type="submit" form="category-form" className="btn btn-primary">Speichern</button>
        </>
      }
    >
      <form id="category-form" onSubmit={save} className="form-stack">
        <label className="field">
          <span className="label">Name *</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => { setName(e.target.value); setError(''); }}
            placeholder="z. B. Rezepte für den Sommer"
            aria-invalid={!!error}
          />
          {error && <span className="field-error">{error}</span>}
        </label>

        <label className="field">
          <span className="label">Gruppe</span>
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>

        <div className="field">
          <span className="label">Symbol</span>
          <div className="emoji-current">
            <span className="emoji-big" aria-hidden="true">{icon}</span>
            <input
              className="emoji-own"
              value={custom}
              onChange={onCustom}
              placeholder="Eigenes Emoji 😊"
              aria-label="Eigenes Emoji von der Tastatur"
              autoComplete="off"
              enterKeyHint="done"
            />
          </div>
          <span className="muted tiny">
            Jedes Emoji deines Geräts geht: ins Feld tippen und auf dem iPhone die 😊-Taste der Tastatur nutzen
            (Mac: Ctrl + Cmd + Leertaste, Windows: Windows-Taste + Punkt).
          </span>
          <div className="emoji-tabs" role="tablist" aria-label="Emoji-Themen">
            {EMOJI_GROUPS.map((g) => (
              <button type="button" role="tab" key={g.id} aria-selected={g.id === tab} className={`chip chip-sm ${g.id === tab ? 'active' : ''}`} onClick={() => setTab(g.id)}>
                {g.label}
              </button>
            ))}
          </div>
          <div className="icon-picker emoji-grid" role="tabpanel" aria-label={emojiGroup.label}>
            {emojiGroup.emojis.map((ic) => (
              <button type="button" key={ic} className={`icon-choice ${ic === icon ? 'active' : ''}`} onClick={() => pickIcon(ic)} aria-label={`Emoji ${ic}`}>
                {ic}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="label">Farbe</span>
          <span className="color-row-label">Hell</span>
          <div className="color-picker">{CATEGORY_COLORS.map(swatch)}</div>
          <span className="color-row-label">Dunkel</span>
          <div className="color-picker">
            {CATEGORY_COLORS_DARK.map(swatch)}
            <label className={`swatch swatch-custom ${customColor ? 'active' : ''}`} style={customColor ? { background: color } : undefined} title="Eigene Farbe">
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#4d0027'} onChange={(e) => setColor(e.target.value)} aria-label="Eigene Farbe wählen" />
              {!customColor && <Icon name="plus" size={14} />}
            </label>
          </div>
        </div>

        <div className="field">
          <span className="label">Vorschau</span>
          <div>
            <span className="chip active" style={{ '--chip-color': color }}>
              <span className="chip-icon">{icon}</span>{name || 'Kategoriename'}
            </span>
          </div>
        </div>
      </form>
    </Modal>
  );
}
