import { useEffect, useMemo, useRef, useState } from "react";
import { price } from "../../vendor/whatmodel/lib/format.ts";
import type { Row } from "../../vendor/whatmodel/lib/fit.ts";
import { MAX_MODELS } from "../compare.ts";
import { runLabel, runsHere } from "../calculator.ts";
import { keyForRepo, type Column } from "../columns.ts";
import { baseModels, modelFor, searchHub, type HubModel } from "../hf.ts";
import { listedModel, OR, type Listing } from "../openrouter.ts";
import type { IndexData, ModelInfo } from "../types.ts";
import { Logo } from "./Logo.tsx";

// Adding a column, or changing what one shows.
export type PickerRequest = { mode: "add" } | { mode: "replace"; index: number };

type Props = {
  request: PickerRequest;
  data: IndexData;
  byId: ReadonlyMap<string, ModelInfo>;
  catalog: Map<string, Row>; // every model placed on the user's setup
  setup: boolean;
  columns: Column[];
  listed: ReadonlyMap<string, Listing> | null; // OpenRouter's models; null while loading
  onPick: (key: string) => void;
  onClose: () => void;
};

// One line in the list: a benchmarked model, a Hugging Face repo (with the model it leads back to, if any), or a
// model on OpenRouter that isn't benchmarked yet.
type Option = { key: string; name: string; sub: string; model?: ModelInfo; hub?: HubModel; listing?: Listing; note?: string };

const PAGE = 50;
const compact = new Intl.NumberFormat("en", { notation: "compact" });

export function PickerDialog({ request, data, byId, catalog, setup, columns, listed, onPick, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  const [query, setQuery] = useState("");
  const [onlyFits, setOnlyFits] = useState(false);
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(PAGE);
  const [hub, setHub] = useState<{ query: string; results: HubModel[] | null; error?: string }>({ query: "", results: null });

  // Search the Hub as the user types, a moment after they stop.
  const trimmed = query.trim();
  useEffect(() => {
    if (trimmed.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      searchHub(trimmed, abort.signal)
        .then((results) => setHub({ query: trimmed, results }))
        .catch((e: unknown) => { if (!abort.signal.aborted) setHub({ query: trimmed, results: [], error: String(e) }); });
    }, 300);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [trimmed]);

  const keys = columns.map((c) => c.key);
  const main = columns[0]?.model?.overall;
  const fits = (m: ModelInfo | undefined) => !onlyFits || (!!m && runsHere(catalog.get(m.id)));

  const searchable = useMemo(() => data.models.map((m) => ({ m, text: `${m.name} ${m.provider} ${m.id} ${m.repo ?? ""}`.toLowerCase() })), [data.models]);
  const local = useMemo((): Option[] => {
    const words = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    return searchable
      .filter(({ m, text }) => words.every((w) => text.includes(w)))
      .map(({ m }) => m)
      .sort((a, b) => (b.overall?.g ?? -1) - (a.overall?.g ?? -1) || a.name.localeCompare(b.name))
      .map((m) => ({ key: m.id, name: m.name, sub: m.provider, model: m }));
  }, [searchable, trimmed]);

  const fromHub = useMemo((): Option[] => {
    if (trimmed.length < 2 || hub.query !== trimmed || !hub.results) return [];
    const listed = new Set(local.slice(0, shown).map((o) => o.key));
    return hub.results.flatMap((h): Option[] => {
      const key = keyForRepo(h.id, data, byId);
      if (listed.has(key)) return [];
      const id = modelFor(h.id, baseModels(h), data.hf);
      const model = id ? byId.get(id) : undefined;
      const own = model?.repo?.toLowerCase() === h.id.toLowerCase();
      const [author, name] = h.id.split("/");
      return [{
        key, name, model, hub: h,
        sub: `${author} · ${compact.format(h.downloads ?? 0)} downloads${h.pipeline_tag ? ` · ${h.pipeline_tag}` : ""}`,
        note: model ? (own ? `Benchmarked as ${model.name}` : `Made from ${model.name}: uses its benchmarks`) : "No benchmark data yet",
      }];
    });
  }, [trimmed, hub, local, shown, data, byId]);

  // Models on sale that whatmodel hasn't benchmarked yet, newest first. They have a price but no score.
  const unbenchmarked = useMemo((): Option[] => {
    if (trimmed.length < 2 || !listed || onlyFits) return [];
    const words = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    return [...listed.values()]
      .filter((l) => words.every((w) => `${l.name} ${l.provider} ${l.id}`.toLowerCase().includes(w)) && !listedModel(l, data.hf, byId))
      .sort((a, b) => b.listed.localeCompare(a.listed))
      .slice(0, 25)
      .map((l) => ({
        key: `${OR}${l.id}`, name: l.name, listing: l, sub: `${l.provider} · on OpenRouter since ${l.listed}`,
        note: `No benchmark data yet · ${l.price === null ? "price unknown" : `API ${price(l.price)}`}`,
      }));
  }, [trimmed, listed, onlyFits, data.hf, byId]);

  const localShown = local.filter((o) => fits(o.model));
  const hubShown = fromHub.filter((o) => fits(o.model));
  const localCount = Math.min(shown, localShown.length);
  const options = [...localShown.slice(0, shown), ...unbenchmarked, ...hubShown];
  const searchingHub = trimmed.length >= 2 && hub.query !== trimmed;

  const replacing = request.mode === "replace" ? columns[request.index] : undefined;
  const full = request.mode === "add" && keys.length >= MAX_MODELS;
  const taken = (key: string) => keys.includes(key);
  const pick = (o: Option) => {
    if (!taken(o.key) && !full) onPick(o.key);
  };
  const action = (o: Option) =>
    o.key === replacing?.key ? "Current" : taken(o.key) ? (request.mode === "add" ? "✓ Added" : "In table") : full ? "Full" : request.mode === "add" ? "Add" : "Choose";

  const line = (o: Option, i: number) => {
    const row = o.model ? catalog.get(o.model.id) : undefined;
    const score = o.model?.overall;
    const delta = main && score && o.key !== keys[0] ? score.g - main.g : null;
    return (
      <li key={`${o.hub ? "hub" : o.listing ? "or" : "m"}:${o.key}`} id={`pick-${i}`} role="option" aria-selected={i === active} aria-disabled={taken(o.key) || full}
        className={[i === active && "active", (taken(o.key) || full) && "taken"].filter(Boolean).join(" ") || undefined}
        onMouseEnter={() => setActive(i)} onClick={() => pick(o)}>
        <span className="p-avatar"><Logo icon={o.hub ? undefined : o.model?.icon} author={o.hub?.id.split("/")[0] ?? o.listing?.author} name={o.sub} /></span>
        <span className="p-model">
          <span className="p-name">{o.name}</span>
          <span className="p-provider">{o.sub}{o.model?.open_weights && !o.hub ? " · open weights" : ""}</span>
        </span>
        <span className="p-score">
          {score ? <><strong>{score.g.toFixed(1)}</strong><span className="pm"> ±{score.pm}</span></> : <span className="none">no score</span>}
          {delta !== null && <span className={`delta ${delta >= 0 ? "up" : "down"}`}>{delta >= 0 ? "+" : "−"}{Math.abs(delta).toFixed(1)}</span>}
        </span>
        <span className={`p-run${(o.hub || o.listing) && !o.model ? " none" : ""}`}>
          {o.note ?? (row ? runLabel(row, setup) : "")}
        </span>
        <span className={`p-action${taken(o.key) ? " done" : ""}`}>{action(o)}</span>
      </li>
    );
  };

  return (
    <dialog ref={dialog} className="picker" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-labelledby="picker-title">
      <div className="picker-inner">
        <span className="grab" aria-hidden="true" />
        <header className="picker-head">
          <h2 id="picker-title">
            {request.mode === "add"
              ? <>Add a model <span className="count">{full ? "all six slots used" : `${MAX_MODELS - keys.length} slot${MAX_MODELS - keys.length === 1 ? "" : "s"} left`}</span></>
              : request.index === 0 ? "Change the main model" : <>Change <em>{replacing?.name}</em></>}
          </h2>
          <button type="button" className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
        </header>
        <input
          type="search" className="picker-search" value={query}
          autoFocus={matchMedia("(pointer: fine)").matches /* a phone's keyboard would cover half the sheet */}
          placeholder="Search by model or publisher: “qwen3.8”, “unsloth”, “bartowski gemma”…"
          aria-label="Search models" aria-controls="picker-list"
          aria-activedescendant={options[active] ? `pick-${active}` : undefined}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setShown(PAGE); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, options.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            else if (e.key === "Enter" && options[active]) { e.preventDefault(); pick(options[active]); }
          }}
        />
        {setup && (
          <label className="check">
            <input type="checkbox" checked={onlyFits} onChange={(e) => { setOnlyFits(e.target.checked); setActive(0); }} />
            Only models that run on my setup
          </label>
        )}

        <ul className="picker-list" id="picker-list" role="listbox" aria-label="Models">
          {(localShown.length > 0 || !trimmed) && (
            <li className="list-head" role="presentation">
              Benchmarked models <span className="pm">{localShown.length}</span>
            </li>
          )}
          {localShown.slice(0, shown).map((o, i) => line(o, i))}
          {localShown.length > shown && (
            <li className="list-more" role="presentation">
              <button type="button" className="more" onClick={() => setShown((s) => s + PAGE)}>Show {Math.min(PAGE, localShown.length - shown)} more</button>
            </li>
          )}
          {localShown.length === 0 && !trimmed && <li className="empty" role="presentation">No benchmarked model runs on your setup.</li>}

          {trimmed.length >= 2 && !onlyFits && (listed === null || unbenchmarked.length > 0) && (
            <li className="list-head" role="presentation">
              New on OpenRouter, not benchmarked yet {listed && <span className="pm">{unbenchmarked.length}</span>}
            </li>
          )}
          {trimmed.length >= 2 && !onlyFits && listed === null && <li className="empty" role="presentation">Checking OpenRouter…</li>}
          {unbenchmarked.map((o, i) => line(o, localCount + i))}

          <li className="list-head" role="presentation">
            On Hugging Face {trimmed.length >= 2 && !searchingHub && <span className="pm">{hubShown.length}</span>}
          </li>
          {trimmed.length < 2 ? (
            <li className="empty" role="presentation">Type a model or publisher name to search every model on Hugging Face.</li>
          ) : searchingHub ? (
            <li className="empty" role="presentation">Searching Hugging Face…</li>
          ) : hub.error ? (
            <li className="empty" role="presentation">Couldn't reach Hugging Face ({hub.error}).</li>
          ) : hubShown.length === 0 ? (
            <li className="empty" role="presentation">Nothing else on Hugging Face matches “{trimmed}”.</li>
          ) : hubShown.map((o, i) => line(o, localCount + unbenchmarked.length + i))}
        </ul>

        <footer className="picker-foot">
          <span className="hint">Scores: whatmodel's overall score, 50 = average model; ± from your main model.</span>
          {request.mode === "add" && <button type="button" className="primary" onClick={() => dialog.current?.close()}>Done</button>}
        </footer>
      </div>
    </dialog>
  );
}
