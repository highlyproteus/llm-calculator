import { useId, useMemo, useState } from "react";
import { MAX_MODELS } from "../compare.ts";
import type { ModelInfo } from "../types.ts";

type Props = {
  models: ModelInfo[];
  selected: ModelInfo[];
  main: string | null;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  onMain: (id: string) => void;
};

const SUGGESTIONS = 12;

export function ModelPicker({ models, selected, main, onAdd, onRemove, onMain }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const full = selected.length >= MAX_MODELS;

  // Every word typed has to appear in the name, maker or id; best-scoring first.
  const searchable = useMemo(() => models.map((m) => ({ m, text: `${m.name} ${m.provider} ${m.id}`.toLowerCase() })), [models]);
  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const taken = new Set(selected.map((m) => m.id));
    return searchable
      .filter(({ m, text }) => !taken.has(m.id) && words.every((w) => text.includes(w)))
      .map(({ m }) => m)
      .sort((a, b) => (b.overall?.g ?? -Infinity) - (a.overall?.g ?? -Infinity) || a.name.localeCompare(b.name))
      .slice(0, SUGGESTIONS);
  }, [query, searchable, selected]);

  const choose = (id: string) => {
    onAdd(id);
    setQuery("");
    setActive(0);
  };

  return (
    <section className="panel picker" aria-labelledby="picker-title">
      <h2 id="picker-title">Models to compare <span className="count">{selected.length} / {MAX_MODELS}</span></h2>
      <ul className="chips">
        {selected.map((m) => (
          <li key={m.id} className={m.id === main ? "chip main" : "chip"}>
            <button
              type="button" className="star" aria-pressed={m.id === main} onClick={() => onMain(m.id)}
              title={m.id === main ? "Main model: the others are measured against it" : "Make this the main model"}
            >
              {m.id === main ? "★" : "☆"}
            </button>
            <span className="chip-name">{m.name}</span>
            <span className="chip-provider">{m.provider}</span>
            <button type="button" className="remove" onClick={() => onRemove(m.id)} aria-label={`Remove ${m.name}`}>×</button>
          </li>
        ))}
      </ul>
      <div className="search">
        <input
          type="search" value={query} disabled={full}
          placeholder={full ? `Remove a model to add another (up to ${MAX_MODELS})` : `Search ${models.length} models by name or maker…`}
          aria-label="Search models" role="combobox" aria-expanded={matches.length > 0} aria-controls={listId}
          aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, matches.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            else if (e.key === "Enter" && matches[active]) { e.preventDefault(); choose(matches[active].id); }
            else if (e.key === "Escape") setQuery("");
          }}
        />
        {matches.length > 0 && (
          <ul className="suggestions" id={listId} role="listbox">
            {matches.map((m, i) => (
              <li
                key={m.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                className={i === active ? "active" : undefined}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(m.id); }}
              >
                <span className="s-name">{m.name}</span>
                <span className="s-provider">{m.provider}</span>
                {m.open_weights && <span className="tag">open weights</span>}
                <span className="s-score" title="whatmodel overall score">{m.overall ? m.overall.g.toFixed(0) : "–"}</span>
              </li>
            ))}
          </ul>
        )}
        {query && !matches.length && <p className="hint">No model matches “{query}”.</p>}
      </div>
    </section>
  );
}
