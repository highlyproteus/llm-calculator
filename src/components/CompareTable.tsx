import { Fragment, useMemo, useState, type ReactNode } from "react";
import { priceOf } from "../../vendor/whatmodel/lib/categories.ts";
import { contextLabel, price } from "../../vendor/whatmodel/lib/format.ts";
import type { Row } from "../../vendor/whatmodel/lib/fit.ts";
import { MAX_MODELS, best, formatDelta, formatScore, groups, higherIsBetter, tally, type BenchRow } from "../compare.ts";
import { hasSetup, runLabel, runsHere } from "../calculator.ts";
import type { State } from "../url.ts";
import type { IndexData, ModelInfo, ResultRow, Score } from "../types.ts";

type Props = {
  data: IndexData;
  selected: ModelInfo[]; // the first is the main model
  results: ReadonlyMap<string, ResultRow[]>;
  placed: Map<string, Row>;
  state: State;
  update: (patch: Partial<State>) => void;
  onAdd: () => void;
  onChangeMain: () => void;
  onMakeMain: (id: string) => void;
  onRemove: (id: string) => void;
};

const signed = (d: number) => (Math.abs(d) < 0.05 ? "±0" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`);

// One section per area, then benchmarks outside every area. Each area row shows the area's combined score
// and opens into the benchmarks behind it.
type Section = { key: string; title: string; description: string; score?: (m: ModelInfo) => Score | undefined };

export function CompareTable({ data, selected, results, placed, state, update, onAdd, onChangeMain, onMakeMain, onRemove }: Props) {
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const benches = useMemo(() => new Map(data.benches.map((b) => [b.id, b])), [data]);
  const n = selected.length;
  const canAdd = n > 0 && n < MAX_MODELS;
  const loading = selected.filter((m) => !results.has(m.id));
  const setup = hasSetup(state.machine, state.budget);

  const perModel = useMemo(() => selected.map((m) => results.get(m.id) ?? []), [selected, results]);
  const minCovered = state.coverage === "any" ? 1 : state.coverage === "all" ? n : Math.min(2, n);
  const grouped = useMemo(
    () => groups(benches, data.areas, perModel, { minCovered, independentOnly: state.independentOnly }),
    [benches, data.areas, perModel, minCovered, state.independentOnly],
  );
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const rowsOf = new Map(grouped.map((g) => [g.area?.id ?? "other", g.rows.filter((r) => words.every((w) => r.bench.name.toLowerCase().includes(w)))]));
  const allRows = [...rowsOf.values()].flat();
  const total = tally(allRows, n);

  const sections: Section[] = [
    ...data.areas.map((a) => ({ key: a.id, title: a.title, description: a.description, score: (m: ModelInfo) => m.areas[a.id] })),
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
        <h2>Start with a main model</h2>
        <p className="hint">Pick the model you want to measure everything else against, such as the one you use today.</p>
        <button type="button" className="primary" onClick={onChangeMain}>Choose a main model</button>
      </section>
    );
  }

  const pad = canAdd ? <td className="add-col" /> : null;
  const cellClass = (i: number, win: boolean) => [i === 0 && "main-col", win && "win"].filter(Boolean).join(" ") || undefined;
  const fact = (label: ReactNode, cells: ReactNode[], winners: number[] = [], title?: string, className?: string) => (
    <tr className={className}>
      <th scope="row" title={title}>{label}</th>
      {cells.map((c, i) => <td key={selected[i].id} className={cellClass(i, winners.includes(i))}>{c}</td>)}
      {pad}
    </tr>
  );
  const scoreCell = (s: Score | undefined, ref: Score | undefined, i: number) => s
    ? <>
        <strong>{s.g.toFixed(1)}</strong><span className="pm"> ±{s.pm}</span>
        {ref && i > 0 && <span className={`delta ${s.g >= ref.g ? "up" : "down"}`}>{signed(s.g - ref.g)}</span>}
      </>
    : <span className="none" title="Not enough comparable results for a score">no score</span>;

  const overall = selected.map((m) => m.overall);
  const prices = selected.map((m) => priceOf(m.api));
  const rows = selected.map((m) => placed.get(m.id));
  const memory = rows.map((r) => r?.need_gb ?? null);

  return (
    <section className="panel compare" aria-labelledby="compare-title">
      <div className="toolbar">
        <div className="toolbar-title">
          <h2 id="compare-title">Comparison</h2>
          <button type="button" className="primary small" onClick={onAdd} disabled={!canAdd}
            title={canAdd ? undefined : "Six models at most: remove one first"}>
            + Add model <span className="slots">{canAdd ? `${MAX_MODELS - n} left` : "full"}</span>
          </button>
        </div>
        <div className="controls">
          <select aria-label="Which benchmarks to list" value={state.coverage} onChange={(e) => update({ coverage: e.target.value as State["coverage"] })}>
            <option value="two">Benchmarks two or more of these models ran</option>
            <option value="all">Benchmarks every one of these models ran</option>
            <option value="any">Every benchmark any of them ran</option>
          </select>
          <label className="check">
            <input type="checkbox" checked={state.independentOnly} onChange={(e) => update({ independentOnly: e.target.checked })} />
            Independent results only
          </label>
          <input type="search" value={filter} placeholder="Find a benchmark" aria-label="Find a benchmark" onChange={(e) => setFilter(e.target.value)} />
          <button type="button" className="ghost" disabled={!expandable.length || searching}
            onClick={() => setOpen(allOpen ? new Set() : new Set(expandable.map((s) => s.key)))}>
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        </div>
      </div>
      <p className="legend">
        <span><span className="swatch" />best in the row</span>
        <span>click an area to see its benchmarks</span>
        <span><i>italic</i>: different tester, not ranked</span>
        <span>°: reported by the model's maker</span>
        <span>hover a number for its source</span>
      </p>

      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th scope="col" className="corner">{loading.length ? "Loading results…" : `${allRows.length} benchmarks`}</th>
              {selected.map((m, i) => (
                <th scope="col" key={m.id} className={i === 0 ? "model-col main-col" : "model-col"}>
                  <span className="role">{i === 0 ? "★ Main model" : "Compared"}</span>
                  <span className="col-name">{m.name}</span>
                  <span className="col-provider">{m.provider}</span>
                  <span className="col-actions">
                    {i === 0
                      ? <button type="button" className="link" onClick={onChangeMain}>Change</button>
                      : <button type="button" className="link" onClick={() => onMakeMain(m.id)}>Make main</button>}
                    <button type="button" className="link quiet" onClick={() => onRemove(m.id)} aria-label={`Remove ${m.name}`}>Remove</button>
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
            {fact("Overall score", overall.map((s, i) => scoreCell(s, overall[0], i)), best(overall.map((s) => s?.g)),
              "whatmodel's combined score across every benchmark: 50 = average model, ± its uncertainty", "score-row overall")}
            {fact("Benchmarks won", total.wins.map((w, i) => <>{w}<span className="pm"> of {total.contested[i]}</span></>),
              best(total.wins.map((w) => w || null)), "Benchmarks where this model has the best result among those from the same tester")}

            {sections.map((s) => {
              const benchRows = rowsOf.get(s.key) ?? [];
              const scores = s.score ? selected.map(s.score) : undefined;
              if (!benchRows.length && !scores?.some(Boolean)) return null;
              const expanded = benchRows.length > 0 && (searching || open.has(s.key));
              const wins = tally(benchRows, n).wins;
              return (
                <Fragment key={s.key}>
                  <tr className={`area-row${expanded ? " expanded" : ""}`}>
                    <th scope="row">
                      <button type="button" className="toggle" aria-expanded={expanded} disabled={!benchRows.length || searching}
                        onClick={() => toggle(s.key)} title={s.description}>
                        <span className={benchRows.length ? "chev" : "chev empty"} aria-hidden="true" />
                        <span className="area-title">{s.title}</span>
                        <span className="area-count">{benchRows.length ? `${benchRows.length} benchmark${benchRows.length === 1 ? "" : "s"}` : "no shared benchmarks"}</span>
                      </button>
                    </th>
                    {selected.map((m, i) => (
                      <td key={m.id} className={cellClass(i, scores ? best(scores.map((x) => x?.g)).includes(i) : false)}>
                        {scores && scoreCell(scores[i], scores[0], i)}
                        {wins[i] > 0 && <span className="won">{wins[i]} won</span>}
                      </td>
                    ))}
                    {pad}
                  </tr>
                  {expanded && benchRows.map((row) => <BenchLine key={row.bench.id} row={row} data={data} cellClass={cellClass} pad={pad} />)}
                </Fragment>
              );
            })}

            <tr className="divider"><th scope="rowgroup" colSpan={n + 1 + (canAdd ? 1 : 0)}>Cost and hardware</th></tr>
            {fact("API price", selected.map((m, i) => prices[i] === null
              ? <span className="none">{m.api ? "price unknown" : "no API"}</span>
              : <>{price(prices[i])}<span className="sub">${m.api!.price_in} in · ${m.api!.price_out} out</span></>), best(prices, true),
              "USD per million tokens, blended 3 input : 1 output, at the listed provider's base rate")}
            {fact(setup ? "On your setup" : "How to run it", rows.map((r) => (r
              ? <span className={setup && !runsHere(r) ? "none" : undefined}>{runLabel(r, setup)}</span>
              : "–")))}
            {fact("Memory needed", memory.map((gb) => (gb === null ? <span className="none">no download</span> : `${gb} GB`)), best(memory, true),
              "Memory the smallest download needs, with an 8k-token conversation")}
            {fact("Weights", selected.map((m) => (m.open_weights ? `Open${m.license ? ` · ${m.license}` : ""}` : "Closed")))}
            {fact("Parameters", selected.map((m) => (m.params_b
              ? `${m.params_b}B${m.active_b && m.active_b < m.params_b ? ` (${m.active_b}B active)` : ""}`
              : <span className="none">undisclosed</span>)))}
            {fact("Context window", selected.map((m) => (m.context_k ? contextLabel(m.context_k) : "–")))}
            {fact("Released", selected.map((m) => m.released ?? "–"))}
          </tbody>
        </table>
      </div>
      {loading.length === 0 && allRows.length === 0 && (
        <p className="empty">
          No benchmark {state.coverage === "any" ? "results" : `that ${state.coverage === "all" ? "all" : "two"} of these models ran`}
          {searching ? " matches that search" : ""}. Try listing every benchmark.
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
  return (
    <tr className="bench-row">
      <th scope="row">
        <a href={bench.url} target="_blank" rel="noreferrer" title={bench.description ?? bench.metric}>{bench.name}</a>
        {lowerBetter && !bench.name.includes("↓") && <span className="tag" title="Lower is better">↓ lower is better</span>}
        {mixed && <span className="tag warn" title="Each model's result comes from a different tester, so the numbers aren't directly comparable and the row isn't ranked">mixed sources</span>}
        {shared && <span className="via">tested by {data.sources[shared]?.name ?? shared}</span>}
      </th>
      {cells.map((c, i) => {
        if (!c) return <td key={i} className={cellClass(i, false)}><span className="none">–</span></td>;
        const r = c.result;
        const source = data.sources[r.ev];
        const tip = [
          `${source?.name ?? r.ev}${r.d ? `, ${r.d}` : ""}`,
          r.by === "independent" ? "Independent evaluation" : r.by === "lab" ? "Reported by the model's maker" : "Community submission",
          shared && !c.comparable ? `Tested by someone other than the rest of this row (${data.sources[shared]?.name ?? shared}), so it isn't ranked against them.` : "",
          c.others ? `${c.others} more result${c.others > 1 ? "s" : ""} for this model on this benchmark.` : "",
          r.note ?? "",
        ].filter(Boolean).join("\n");
        const showDelta = ref && i > 0 && ref.result.ev === r.ev;
        return (
          <td key={i} className={[cellClass(i, winners.includes(i)), shared && !c.comparable && "offside"].filter(Boolean).join(" ") || undefined}>
            <a href={r.url} target="_blank" rel="noreferrer" title={tip}>{formatScore(bench, r.s)}</a>
            {r.by !== "independent" && <sup className="lab" title="Reported by the model's maker">°</sup>}
            {showDelta && (
              <span className={`delta ${(r.s >= ref.result.s) !== lowerBetter ? "up" : "down"}`}>{formatDelta(bench, r.s, ref.result.s)}</span>
            )}
          </td>
        );
      })}
      {pad}
    </tr>
  );
}
