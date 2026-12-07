import { Fragment, useMemo, useState, type ReactNode } from "react";
import { priceOf } from "../../vendor/whatmodel/lib/categories.ts";
import { contextLabel, price } from "../../vendor/whatmodel/lib/format.ts";
import type { Row } from "../../vendor/whatmodel/lib/fit.ts";
import { MAX_MODELS, best, deltaShown, formatDelta, formatScore, groups, higherIsBetter, tally, type BenchRow } from "../compare.ts";
import { hasSetup, runLabel, runsHere, setupSummary } from "../calculator.ts";
import { HF, type Column } from "../columns.ts";
import { Logo } from "./Logo.tsx";
import { Settings } from "./Settings.tsx";
import type { State } from "../url.ts";
import type { AreaInfo, BenchInfo, IndexData, ModelInfo, ResultRow, Score } from "../types.ts";

type Props = {
  data: IndexData;
  columns: Column[]; // the first is the main model
  perColumn: ResultRow[][]; // each column's results: the model's, and what its Hugging Face repos publish
  hubBenches: BenchInfo[]; // benchmarks those Hugging Face results refer to
  loading: string[]; // names of columns still fetching
  placed: Map<string, Row>;
  state: State;
  update: (patch: Partial<State>) => void;
  onAdd: () => void;
  onChange: (index: number) => void;
  onMakeMain: (key: string) => void;
  onRemove: (key: string) => void;
};

const signed = (d: number) => (Math.abs(d) < 0.05 ? "±0" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`);

// One section per area, then results published on Hugging Face, then benchmarks outside every area. An area row
// shows the area's combined score and opens into the benchmarks behind it.
type Section = { key: string; title: string; description: string; score?: (m: ModelInfo) => Score | undefined };

export function CompareTable({ data, columns, perColumn, hubBenches, loading, placed, state, update, onAdd, onChange, onMakeMain, onRemove }: Props) {
  const [filter, setFilter] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null); // one area (or "cost") shown alone; null shows everything
  const n = columns.length;
  const canAdd = n > 0 && n < MAX_MODELS;
  const setup = hasSetup(state.machine, state.budget);
  const summary = setupSummary(state.machine, state.budget);

  const benches = useMemo(() => new Map([...data.benches, ...hubBenches].map((b) => [b.id, b])), [data.benches, hubBenches]);
  const hubArea = useMemo((): AreaInfo => ({
    id: "hf", label: "Hugging Face", title: "Published on Hugging Face",
    description: "Results each repo lists in its eval results on the Hugging Face Hub, shown exactly as published and never ranked.",
    benchmarks: hubBenches.map((b) => b.id),
  }), [hubBenches]);
  const areas = useMemo(() => [...data.areas, hubArea], [data.areas, hubArea]);
  const minCovered = state.coverage === "any" ? 1 : state.coverage === "all" ? n : Math.min(2, n);
  const grouped = useMemo(
    () => groups(benches, areas, perColumn, { minCovered, independentOnly: state.independentOnly }),
    [benches, areas, perColumn, minCovered, state.independentOnly],
  );
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const rowsOf = new Map(grouped.map((g) => [g.area?.id ?? "other", g.rows.filter((r) => words.every((w) => r.bench.name.toLowerCase().includes(w)))]));
  const allRows = [...rowsOf.values()].flat();
  const total = tally(allRows, n);

  const sections: Section[] = [
    ...data.areas.map((a) => ({ key: a.id, title: a.title, description: a.description, score: (m: ModelInfo) => m.areas[a.id] })),
    { key: hubArea.id, title: hubArea.title, description: hubArea.description },
    { key: "other", title: "Other benchmarks", description: "Benchmarks that aren't part of the six areas: languages, knowledge, safety and more." },
  ];
  const expandable = sections.filter((s) => rowsOf.get(s.key)?.length);
  const allOpen = expandable.length > 0 && expandable.every((s) => open.has(s.key));
  const toggle = (key: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  if (n === 0) {
    return (
      <section className="panel compare start">
        <span className="start-mark" aria-hidden="true">=</span>
        <h2>Start with a main model</h2>
        <p className="hint">Pick the model you want to measure everything else against, such as the one you use today.</p>
        <button type="button" className="primary" onClick={onAdd}>Choose a main model</button>
      </section>
    );
  }

  // The areas with something to show, as tabs above the table; "cost" is the price and hardware rows.
  const scoresOf = (s: Section) => (s.score ? columns.map((c) => (c.model ? s.score!(c.model) : undefined)) : undefined);
  const listed = sections.filter((s) => rowsOf.get(s.key)?.length || scoresOf(s)?.some(Boolean));
  const tabs = [...listed.map((s) => ({ key: s.key, label: s.title, count: rowsOf.get(s.key)?.length ?? 0 })), { key: "cost", label: "Cost and hardware", count: 0 }];
  const shown = focus !== null && tabs.some((t) => t.key === focus) ? focus : null;

  const pad = canAdd ? <td className="add-col" /> : null;
  const cellClass = (i: number, win: boolean) => [i === 0 && "main-col", win && "win"].filter(Boolean).join(" ") || undefined;
  const fact = (label: ReactNode, cells: ReactNode[], winners: number[] = [], title?: string, className?: string) => (
    <tr className={className}>
      <th scope="row" title={title}>{label}</th>
      {cells.map((c, i) => <td key={columns[i].key} className={cellClass(i, winners.includes(i))}>{c}</td>)}
      {pad}
    </tr>
  );
  const noModel = <span className="none" title="No benchmark data for this repo or the model it was made from">–</span>;
  const scoreCell = (s: Score | undefined, ref: Score | undefined, i: number, c: Column) => s
    ? <>
        <strong>{s.g.toFixed(1)}</strong><span className="pm"> ±{s.pm}</span>
        {ref && i > 0 && <span className={`delta ${s.g >= ref.g ? "up" : "down"}`}>{signed(s.g - ref.g)}</span>}
        <span className="bar" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, s.g))}%` }} /></span>
      </>
    : c.model ? <span className="none" title="Not enough comparable results for a score">no score</span> : noModel;

  const models = columns.map((c) => c.model);
  const listings = columns.map((c) => (c.model ? undefined : c.listing)); // price and context for a model without benchmarks
  const overall = models.map((m) => m?.overall);
  const prices = models.map((m, i) => (m ? priceOf(m.api) : listings[i]?.price ?? null));
  const rows = models.map((m) => (m ? placed.get(m.id) : undefined));
  const memory = rows.map((r) => r?.need_gb ?? null);

  return (
    <section className="panel compare" aria-labelledby="compare-title">
      <div className="toolbar">
        <div className="toolbar-title">
          <h2 id="compare-title">Comparison</h2>
          <span className="count">{n} of {MAX_MODELS} models</span>
          {summary && <button type="button" className="setup-chip" title="Your setup: change it in Settings" onClick={() => setSettingsOpen(true)}>{summary}</button>}
        </div>
        <div className="toolbar-tools">
          <input type="search" className="bench-search" value={filter} placeholder="Find a benchmark" aria-label="Find a benchmark"
            onChange={(e) => setFilter(e.target.value)} />
          <button type="button" className="ghost" disabled={!expandable.length || searching || shown !== null}
            onClick={() => setOpen(allOpen ? new Set() : new Set(expandable.map((s) => s.key)))}>
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
          <button type="button" className="ghost" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}>Settings</button>
          <button type="button" className="primary" onClick={onAdd} disabled={!canAdd}
            title={canAdd ? undefined : "Six models at most: remove one first"}>
            + Add model <span className="slots">{canAdd ? `${MAX_MODELS - n} left` : "full"}</span>
          </button>
        </div>
      </div>
      <div className="chips" role="group" aria-label="Show one area">
        <button type="button" className="chip" aria-pressed={shown === null} onClick={() => setFocus(null)}>
          All <span className="chip-count">{allRows.length}</span>
        </button>
        {tabs.map((t) => (
          <button type="button" key={t.key} className="chip" aria-pressed={shown === t.key} onClick={() => setFocus(t.key)}>
            {t.label}{t.count > 0 && <span className="chip-count">{t.count}</span>}
          </button>
        ))}
      </div>
      {settingsOpen && <Settings state={state} update={update} onClose={() => setSettingsOpen(false)} />}

      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th scope="col" className="corner">{loading.length ? `Loading ${loading.join(", ")}…` : `${allRows.length} benchmark${allRows.length === 1 ? "" : "s"}`}</th>
              {columns.map((c, i) => (
                <th scope="col" key={c.key} className={i === 0 ? "model-col main-col" : "model-col"}>
                  <span className="role">{i === 0 ? "★ Main model" : "Compared"}</span>
                  <button type="button" className="col-change" onClick={() => onChange(i)} title={`Change ${c.name} to another model`}>
                    <Logo icon={c.icon} author={c.author} name={c.provider} />
                    <span className="col-name">{c.name}</span>
                    <span className="col-provider">{c.provider}{c.key.startsWith(HF) ? " · Hugging Face" : ""}</span>
                    <span className="change-hint">Change ▾</span>
                  </button>
                  {c.key.startsWith(HF) && (
                    <span className="col-from">
                      {c.madeFrom && c.model ? <>Made from {c.model.name}</> : !c.model && !loading.includes(c.name) ? "No benchmark data yet" : null}
                      {c.repo && <> <a href={`https://huggingface.co/${c.repo}`} target="_blank" rel="noreferrer">↗</a></>}
                    </span>
                  )}
                  {c.listing && !c.model && (
                    <span className="col-from">
                      No benchmark data yet <a href={`https://openrouter.ai/${c.listing.id}`} target="_blank" rel="noreferrer" title="Listed on OpenRouter">↗</a>
                    </span>
                  )}
                  <span className="col-actions">
                    {i > 0 && <button type="button" className="link" onClick={() => onMakeMain(c.key)}>Make main</button>}
                    <button type="button" className="link quiet" onClick={() => onRemove(c.key)} aria-label={`Remove ${c.name}`}>Remove</button>
                  </span>
                </th>
              ))}
              {canAdd && (
                <th scope="col" className="add-col">
                  <button type="button" className="add-slot" onClick={onAdd}>
                    <span className="plus" aria-hidden="true">+</span> Add model
                    <span className="slots">{MAX_MODELS - n} left</span>
                  </button>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {fact("Overall score", overall.map((s, i) => scoreCell(s, overall[0], i, columns[i])), best(overall.map((s) => s?.g)),
              "whatmodel's combined score across every benchmark: 50 = average model, ± its uncertainty", "overall")}
            {fact("Benchmarks won", total.wins.map((w, i) => <>{w}<span className="pm"> of {total.contested[i]}</span></>),
              best(total.wins.map((w) => w || null)), "Benchmarks where this model has the best result among those from the same tester (results published on Hugging Face aren't counted)")}

            {listed.filter((s) => shown === null || shown === s.key).map((s) => {
              const benchRows = rowsOf.get(s.key) ?? [];
              const scores = scoresOf(s);
              const expanded = benchRows.length > 0 && (searching || shown === s.key || open.has(s.key));
              const wins = tally(benchRows, n).wins;
              return (
                <Fragment key={s.key}>
                  <tr className={`area-row${expanded ? " expanded" : ""}`}>
                    <th scope="row">
                      <button type="button" className="toggle" aria-expanded={expanded} disabled={!benchRows.length || searching || shown === s.key}
                        onClick={() => toggle(s.key)} title={s.description}>
                        <span className={benchRows.length ? "chev" : "chev empty"} aria-hidden="true" />
                        <span className="area-title">{s.title}</span>
                        <span className="area-count">{benchRows.length ? `${benchRows.length} benchmark${benchRows.length === 1 ? "" : "s"}` : "no shared benchmarks"}</span>
                      </button>
                    </th>
                    {columns.map((c, i) => (
                      <td key={c.key} className={cellClass(i, scores ? best(scores.map((x) => x?.g)).includes(i) : false)}>
                        {scores && scoreCell(scores[i], scores[0], i, c)}
                        {wins[i] > 0 && <span className="won">{wins[i]} won</span>}
                      </td>
                    ))}
                    {pad}
                  </tr>
                  {expanded && benchRows.map((row) => <BenchLine key={row.bench.id} row={row} data={data} cellClass={cellClass} pad={pad} />)}
                </Fragment>
              );
            })}

            {(shown === null || shown === "cost") && <>
              <tr className="divider"><th scope="rowgroup" colSpan={n + 1 + (canAdd ? 1 : 0)}><span>Cost and hardware</span></th></tr>
              {fact("API price", models.map((m, i) => {
                const from = m?.api ?? listings[i];
                return !from ? noModel : prices[i] === null
                  ? <span className="none">{m && !m.api ? "no API" : "price unknown"}</span>
                  : <>{price(prices[i])}<span className="sub">${from.price_in} in · ${from.price_out} out{m ? "" : " · OpenRouter"}</span></>;
              }), best(prices, true),
                "USD per million tokens, blended 3 input : 1 output, at the listed provider's base rate")}
              {fact(setup ? "On your setup" : "How to run it", rows.map((r) => (r
                ? <span className={setup && !runsHere(r) ? "none" : undefined}>{runLabel(r, setup)}</span>
                : noModel)))}
              {fact("Memory needed", memory.map((gb, i) => (!models[i] ? noModel : gb === null ? <span className="none">no download</span> : `${gb} GB`)), best(memory, true),
                "Memory the smallest download needs, with an 8k-token conversation")}
              {fact("Weights", models.map((m, i) => (m ? (m.open_weights ? `Open${m.license ? ` · ${m.license}` : ""}` : "Closed")
                : listings[i] ? (listings[i].open ? "Open" : "Closed") : noModel)))}
              {fact("Parameters", models.map((m) => (!m ? noModel : m.params_b
                ? `${m.params_b}B${m.active_b && m.active_b < m.params_b ? ` (${m.active_b}B active)` : ""}`
                : <span className="none">undisclosed</span>)))}
              {fact("Context window", models.map((m, i) => {
                const k = m?.context_k ?? listings[i]?.context_k;
                return k ? contextLabel(k) : "–";
              }))}
              {/* OpenRouter says when it listed a model, not when the maker released it: that can be days later. */}
              {fact("Released", models.map((m, i) => m?.released ?? (listings[i]
                ? <span className="none" title="The release date isn't known; this is when OpenRouter started listing it">listed {listings[i].listed.slice(0, 7)}<span className="sub">on OpenRouter</span></span>
                : "–")))}
            </>}
          </tbody>
        </table>
      </div>
      {loading.length === 0 && allRows.length === 0 && (
        <p className="empty">
          No benchmark {state.coverage === "any" ? "results" : `that ${state.coverage === "all" ? "all" : "two"} of these models ran`}
          {searching ? " matches that search" : ""}. Open Settings to list every benchmark.
        </p>
      )}
    </section>
  );
}

function BenchLine({ row, data, cellClass, pad }: {
  row: BenchRow; data: IndexData; cellClass: (i: number, win: boolean) => string | undefined; pad: ReactNode;
}) {
  const { bench, cells, shared, mixed, winners } = row;
  const ref = cells[0];
  const lowerBetter = !higherIsBetter(bench);
  const sourceName = (ev: string) => data.sources[ev]?.name ?? ev;
  return (
    <tr className="bench-row">
      <th scope="row">
        <a href={bench.url} target="_blank" rel="noreferrer" title={bench.description ?? bench.metric}>{bench.name}</a>
        {!bench.published && lowerBetter && !bench.name.includes("↓") && <span className="tag" title="Lower is better">↓ lower is better</span>}
        {mixed && <span className="tag warn" title="Each model's result comes from a different tester, so the numbers aren't directly comparable and the row isn't ranked">mixed sources</span>}
        {shared && <span className="via">tested by {sourceName(shared)}</span>}
        {bench.published && <span className="via">as published on Hugging Face · not ranked</span>}
      </th>
      {cells.map((c, i) => {
        if (!c) return <td key={i} className={cellClass(i, false)}><span className="none">–</span></td>;
        const r = c.result;
        const tip = [
          `${sourceName(r.ev)}${r.d ? `, ${r.d}` : ""}`,
          r.by === "independent" ? "Independent evaluation" : r.by === "lab" ? "Reported by the model's maker" : "Community submission",
          shared && !c.comparable ? `Tested by someone other than the rest of this row (${sourceName(shared)}), so it isn't ranked against them.` : "",
          c.others ? `${c.others} more result${c.others > 1 ? "s" : ""} for this model on this benchmark.` : "",
          r.note ?? "",
        ].filter(Boolean).join("\n");
        return (
          <td key={i} className={[cellClass(i, winners.includes(i)), shared && !c.comparable && "offside"].filter(Boolean).join(" ") || undefined}>
            <a href={r.url} target="_blank" rel="noreferrer" title={tip}>{formatScore(bench, r.s)}</a>
            {r.by !== "independent" && <sup className="lab" title={r.by === "lab" ? "Reported by the model's maker" : "Community submission"}>°</sup>}
            {ref && deltaShown(row, i) && (
              <span className={`delta ${(r.s >= ref.result.s) !== lowerBetter ? "up" : "down"}`}>{formatDelta(bench, r.s, ref.result.s)}</span>
            )}
          </td>
        );
      })}
      {pad}
    </tr>
  );
}
