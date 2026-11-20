import { useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../../vendor/whatmodel/lib/fit.ts";
import { MAX_MODELS } from "../compare.ts";
import { closeTo, hasSetup, runLabel, runsHere, scoreIn, WITHIN } from "../calculator.ts";
import type { State } from "../url.ts";
import type { IndexData, ModelInfo } from "../types.ts";

// What opened the list: choosing the main model, or adding models (optionally pre-filtered to the
// ones close to the main model that run on the user's setup).
export type PickerRequest = { mode: "main" | "add"; close?: boolean; fits?: boolean };

type Props = {
  request: PickerRequest;
  data: IndexData;
  catalog: Map<string, Row>; // every model scored on state.area and placed on the user's setup
  state: State;
  update: (patch: Partial<State>) => void;
  main: ModelInfo | null;
  selected: string[];
  onPick: (id: string) => void;
  onClose: () => void;
};

const PAGE = 60;

export function PickerDialog({ request, data, catalog, state, update, main, selected, onPick, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  const adding = request.mode === "add";
  const setup = hasSetup(state.machine, state.budget);
  const reference = adding && main ? scoreIn(main, state.area) : undefined;
  const [query, setQuery] = useState("");
  const [close, setClose] = useState(!!request.close && !!reference);
  const [fits, setFits] = useState(!!request.fits && setup);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(PAGE);
  const left = MAX_MODELS - selected.length;

  const searchable = useMemo(() => data.models.map((m) => ({ m, text: `${m.name} ${m.provider} ${m.id}`.toLowerCase() })), [data.models]);
  const list = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return searchable
      .filter(({ m, text }) => {
        const row = catalog.get(m.id);
        return words.every((w) => text.includes(w))
          && (!open || m.open_weights)
          && (!fits || runsHere(row))
          && (!close || !reference || closeTo(row?.score, reference.g, state.within));
      })
      .map(({ m }) => ({ m, row: catalog.get(m.id) }))
      .sort((a, b) => (b.row?.score ?? -1) - (a.row?.score ?? -1) || a.m.name.localeCompare(b.m.name));
  }, [searchable, catalog, query, open, fits, close, reference, state.within]);

  const visible = list.slice(0, shown);
  const status = (id: string) =>
    id === main?.id ? "Main" : selected.includes(id) ? (adding ? "Added" : "Make main") : adding ? (left > 0 ? "Add" : "Full") : "Choose";
  const disabled = (id: string) => adding && (selected.includes(id) || left <= 0);
  const pick = (id: string) => {
    if (!disabled(id)) onPick(id);
  };
  const areaLabel = state.area === "overall" ? "Overall" : data.areas.find((a) => a.id === state.area)?.title ?? state.area;

  return (
    <dialog ref={dialog} className="picker" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-labelledby="picker-title">
      <div className="picker-inner">
        <header className="picker-head">
          <h2 id="picker-title">
            {adding ? <>Add models <span className="count">{left > 0 ? `${left} of ${MAX_MODELS - 1} slots left` : "all slots used"}</span></> : "Choose your main model"}
          </h2>
          <button type="button" className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
        </header>
        {!adding && <p className="hint">Everything else is measured against it. Pick the model you use today or want to replace.</p>}
        <input
          type="search" className="picker-search" autoFocus value={query}
          placeholder={`Search ${data.models.length} models by name or maker`}
          aria-label="Search models" aria-controls="picker-list"
          aria-activedescendant={visible[active] ? `pick-${visible[active].m.id}` : undefined}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setShown(PAGE); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, visible.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            else if (e.key === "Enter" && visible[active]) { e.preventDefault(); pick(visible[active].m.id); }
          }}
        />
        <div className="picker-filters">
          {adding && main && (
            <button type="button" className="filter" aria-pressed={close} disabled={!reference} onClick={() => setClose((v) => !v)}
              title={reference ? undefined : `${main.name} has no ${areaLabel.toLowerCase()} score`}>
              Close to {main.name}
            </button>
          )}
          {close && reference && (
            <select aria-label="Points from the main model" value={state.within} onChange={(e) => update({ within: Number(e.target.value) })}>
              {WITHIN.map((w) => <option key={w} value={w}>within ±{w} points</option>)}
            </select>
          )}
          <button type="button" className="filter" aria-pressed={fits} disabled={!setup} onClick={() => setFits((v) => !v)}
            title={setup ? undefined : "Set your machine or budget first"}>
            Runs on your setup
          </button>
          <button type="button" className="filter" aria-pressed={open} onClick={() => setOpen((v) => !v)}>Open weights</button>
          <label className="score-on">
            Score
            <select value={state.area} onChange={(e) => update({ area: e.target.value })}>
              <option value="overall">Overall</option>
              {data.areas.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </label>
        </div>

        <ul className="picker-list" id="picker-list" role="listbox" aria-label="Models">
          {visible.map(({ m, row }, i) => {
            const delta = reference && row?.score != null && m.id !== main?.id ? row.score - reference.g : null;
            const label = status(m.id);
            return (
              <li key={m.id} id={`pick-${m.id}`} role="option" aria-selected={i === active} aria-disabled={disabled(m.id)}
                className={[i === active && "active", disabled(m.id) && "taken"].filter(Boolean).join(" ") || undefined}
                onMouseEnter={() => setActive(i)} onClick={() => pick(m.id)}>
                <span className="p-model">
                  <span className="p-name">{m.name}</span>
                  <span className="p-provider">
                    {m.provider}{m.open_weights ? " · open weights" : ""}{row?.thin ? " · few results" : ""}
                  </span>
                </span>
                <span className="p-score">
                  {row?.score != null ? <><strong>{row.score.toFixed(1)}</strong><span className="pm"> ±{row.pm}</span></> : <span className="none">no score</span>}
                  {delta !== null && <span className={`delta ${delta >= 0 ? "up" : "down"}`}>{delta >= 0 ? "+" : "−"}{Math.abs(delta).toFixed(1)}</span>}
                </span>
                <span className={`p-run${row && setup && !runsHere(row) ? " none" : ""}`}>{row ? runLabel(row, setup) : ""}</span>
                <span className={`p-action ${label === "Added" || label === "Main" ? "done" : ""}`}>{label === "Added" ? "✓ Added" : label}</span>
              </li>
            );
          })}
          {list.length === 0 && <li className="empty">No model matches. Try fewer words or turn a filter off.</li>}
        </ul>

        <footer className="picker-foot">
          <span className="hint">
            {list.length > shown ? `Showing ${shown} of ${list.length}` : `${list.length} model${list.length === 1 ? "" : "s"}`}
            {" · "}{areaLabel} score, 50 = average model
          </span>
          {list.length > shown && <button type="button" className="more" onClick={() => setShown((s) => s + PAGE)}>Show more</button>}
          {adding && <button type="button" className="primary" onClick={() => dialog.current?.close()}>Done</button>}
        </footer>
      </div>
    </dialog>
  );
}
