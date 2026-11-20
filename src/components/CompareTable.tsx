import { Fragment, useMemo, useState, type ReactNode } from "react";
import { priceOf } from "../../vendor/whatmodel/lib/categories.ts";
import { contextLabel, price, whereLabel } from "../../vendor/whatmodel/lib/format.ts";
import type { Row } from "../../vendor/whatmodel/lib/fit.ts";
import { best, formatDelta, formatScore, groups, higherIsBetter, tally, type BenchRow } from "../compare.ts";
import type { State } from "../url.ts";
import type { IndexData, ModelInfo, ResultRow, Score } from "../types.ts";

type Props = {
  data: IndexData;
  selected: ModelInfo[];
  main: string | null;
  results: ReadonlyMap<string, ResultRow[]>;
  placed: Map<string, Row>;
  state: State;
  update: (patch: Partial<State>) => void;
};

const signed = (d: number, digits = 1) => (Math.abs(d) < 10 ** -digits / 2 ? "±0" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(digits)}`);

export function CompareTable({ data, selected, main, results, placed, state, update }: Props) {
  const [filter, setFilter] = useState("");
  const benches = useMemo(() => new Map(data.benches.map((b) => [b.id, b])), [data]);
  const mainIndex = selected.findIndex((m) => m.id === main);
  const loading = selected.filter((m) => !results.has(m.id));
  const n = selected.length;

  const perModel = useMemo(() => selected.map((m) => results.get(m.id) ?? []), [selected, results]);
  const minCovered = state.coverage === "any" ? 1 : state.coverage === "all" ? n : Math.min(2, n);
  const grouped = useMemo(
    () => groups(benches, data.areas, perModel, { minCovered, independentOnly: state.independentOnly }, Math.max(0, mainIndex)),
    [benches, data.areas, perModel, minCovered, state.independentOnly, mainIndex],
  );
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = grouped
    .map((g) => ({ ...g, rows: g.rows.filter((r) => words.every((w) => r.bench.name.toLowerCase().includes(w))) }))
    .filter((g) => g.rows.length);
  const total = tally(visible.flatMap((g) => g.rows), n);
  const benchCount = visible.reduce((t, g) => t + g.rows.length, 0);

  const cellClass = (i: number, win: boolean) => [i === mainIndex && "main-col", win && "win"].filter(Boolean).join(" ") || undefined;

  // A summary row: one cell per model, with the winners highlighted.
  const fact = (label: ReactNode, cells: ReactNode[], winners: number[] = [], title?: string) => (
    <tr>
      <th scope="row" title={title}>{label}</th>
      {cells.map((c, i) => <td key={selected[i].id} className={cellClass(i, winners.includes(i))}>{c}</td>)}
    </tr>
  );

  const scoreRow = (label: string, pick: (m: ModelInfo) => Score | undefined, title: string) => {
    const scores = selected.map(pick);
    const ref = mainIndex >= 0 ? scores[mainIndex] : undefined;
    return fact(label, scores.map((s, i) => s
      ? <>
          <strong>{s.g.toFixed(1)}</strong><span className="pm"> ±{s.pm}</span>
          {ref && i !== mainIndex && <span className={`delta ${s.g >= ref.g ? "up" : "down"}`}>{signed(s.g - ref.g)}</span>}
        </>
      : <span className="none" title="Not enough comparable results for a score">–</span>), best(scores.map((s) => s?.g)), title);
  };

  const prices = selected.map((m) => priceOf(m.api));
  const rows = selected.map((m) => placed.get(m.id));
  const memory = rows.map((r) => r?.need_gb ?? null);
  const machineSet = state.machine.kind !== "any" || state.budget !== "any";

  return (
    <section className="panel compare" aria-labelledby="compare-title">
      <div className="compare-head">
        <h2 id="compare-title">Side by side</h2>
        <div className="controls">
          <label>
            Benchmarks
            <select value={state.coverage} onChange={(e) => update({ coverage: e.target.value as State["coverage"] })}>
              <option value="two">Run on two or more of these models</option>
              <option value="all">Run on every one of these models</option>
              <option value="any">Every result, even unmatched</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={state.independentOnly} onChange={(e) => update({ independentOnly: e.target.checked })} />
            Independent results only (hide numbers reported by the model's maker)
          </label>
          <label>
            Filter
            <input type="search" value={filter} placeholder="e.g. SWE-bench" onChange={(e) => setFilter(e.target.value)} />
          </label>
        </div>
      </div>
      {n === 0 ? (
        <p className="empty">Add a model above to start comparing.</p>
      ) : (<>
        <p className="legend">
          <span><span className="swatch" />best comparable result</span>
          <span><i>italic</i>: run by a different evaluator than the rest of the row, so not ranked</span>
          <span>°: reported by the model's own maker</span>
          <span>small ±: difference from the main model, same evaluator only</span>
          <span>hover a number for its source; click to open it</span>
        </p>
        <div className="table-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th scope="col" className="corner">{benchCount} benchmarks</th>
                {selected.map((m, i) => (
                  <th scope="col" key={m.id} className={i === mainIndex ? "main-col" : undefined}>
                    <span className="col-name">{m.name}</span>
                    <span className="col-provider">{m.provider}{i === mainIndex ? " · main" : ""}</span>
                    {i !== mainIndex && (
                      <button type="button" className="link" onClick={() => update({ main: m.id })}>make main</button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="section"><th scope="rowgroup" colSpan={n + 1}>Summary</th></tr>
              {scoreRow("Overall score", (m) => m.overall, "whatmodel's combined score across every benchmark (50 = average model, ± its uncertainty)")}
              {data.areas.map((a) => (
                <Fragment key={a.id}>{scoreRow(a.title, (m) => m.areas[a.id], `${a.description} Combined score from this area's benchmarks only.`)}</Fragment>
              ))}
              {fact("Benchmarks won", selected.map((_, i) => (
                <>{total.wins[i]}<span className="pm"> of {total.contested[i]}</span></>
              )), best(total.wins.map((w) => w || null)), "Benchmarks below where this model has the best comparable result, out of those it could be ranked on")}
              {fact("API price", selected.map((m, i) => prices[i] === null
                ? <span className="none">{m.api ? "price unknown" : "no API"}</span>
                : <>{price(prices[i])}<span className="pm"> ${m.api!.price_in} in · ${m.api!.price_out} out</span></>), best(prices, true),
                "USD per million tokens, blended 3 input : 1 output, at the listed provider's base rate")}
              {fact(machineSet ? "On your machine / budget" : "How to run it", rows.map((r) => {
                if (!r) return "–";
                if (r.where !== "none") return whereLabel(r) + (r.quant ? ` · ${r.quant}` : "");
                const why = [
                  r.need_gb !== null && `download needs ${r.need_gb} GB`,
                  r.over_budget && (r.price === null ? "API price unknown" : `API ${price(r.price)} is over budget`),
                ].filter(Boolean);
                return <span className="none">✗ {why.join("; ") || "no way to run it"}</span>;
              }))}
              {fact("Smallest download needs", memory.map((gb) => (gb === null ? <span className="none">no download</span> : `${gb} GB`)), best(memory, true),
                "Memory the smallest download needs, with an 8k-token conversation")}
              {fact("Weights", selected.map((m) => (m.open_weights ? `Open${m.license ? ` · ${m.license}` : ""}` : "Closed")))}
              {fact("Parameters", selected.map((m) => (m.params_b
                ? `${m.params_b}B${m.active_b && m.active_b < m.params_b ? ` (${m.active_b}B active)` : ""}`
                : <span className="none">undisclosed</span>)))}
              {fact("Context window", selected.map((m) => (m.context_k ? contextLabel(m.context_k) : "–")))}
              {fact("Released", selected.map((m) => m.released ?? "–"))}
            </tbody>
            {loading.length > 0 && (
              <tbody><tr><td colSpan={n + 1} className="loading">Loading results for {loading.map((m) => m.name).join(", ")}…</td></tr></tbody>
            )}
            {visible.map((g) => {
              const wins = tally(g.rows, n).wins;
              return (
                <tbody key={g.area?.id ?? "other"}>
                  <tr className="section">
                    <th scope="rowgroup" title={g.area?.description}>{g.area?.title ?? "Other benchmarks"} <span className="pm">{g.rows.length}</span></th>
                    {selected.map((m, i) => (
                      <td key={m.id} className={i === mainIndex ? "main-col" : undefined}>{wins[i] ? `${wins[i]} won` : ""}</td>
                    ))}
                  </tr>
                  {g.rows.map((row) => <BenchLine key={row.bench.id} row={row} data={data} mainIndex={mainIndex} cellClass={cellClass} />)}
                </tbody>
              );
            })}
          </table>
          {loading.length === 0 && benchCount === 0 && (
            <p className="empty">
              No benchmark {state.coverage === "any" ? "results" : `is shared by ${state.coverage === "all" ? "all" : "two"} of these models`}
              {words.length ? " matching the filter" : ""}. Try showing every result.
            </p>
          )}
        </div>
      </>)}
    </section>
  );
}

function BenchLine({ row, data, mainIndex, cellClass }: {
  row: BenchRow; data: IndexData; mainIndex: number; cellClass: (i: number, win: boolean) => string | undefined;
}) {
  const { bench, cells, shared, mixed, winners } = row;
  const ref = mainIndex >= 0 ? cells[mainIndex] : undefined;
  const lowerBetter = !higherIsBetter(bench);
  return (
    <tr>
      <th scope="row">
        <a href={bench.url} target="_blank" rel="noreferrer" title={bench.description ?? bench.metric}>{bench.name}</a>
        {lowerBetter && !bench.name.includes("↓") && <span className="tag" title="Lower is better">↓ lower is better</span>}
        {mixed && <span className="tag warn" title="Each model's result comes from a different evaluator, so the numbers aren't directly comparable and the row isn't ranked">mixed sources</span>}
        {shared && <span className="via">via {data.sources[shared]?.name ?? shared}</span>}
      </th>
      {cells.map((c, i) => {
        if (!c) return <td key={i} className={cellClass(i, false)}><span className="none">–</span></td>;
        const r = c.result;
        const source = data.sources[r.ev];
        const tip = [
          `${source?.name ?? r.ev}${r.d ? `, ${r.d}` : ""}`,
          r.by === "independent" ? "Independent evaluation" : r.by === "lab" ? "Reported by the model's maker" : "Community submission",
          shared && !c.comparable ? `Run by a different evaluator than the others in this row (${data.sources[shared]?.name ?? shared}), so it isn't ranked against them.` : "",
          c.others ? `${c.others} more result${c.others > 1 ? "s" : ""} for this model on this benchmark.` : "",
          r.note ?? "",
        ].filter(Boolean).join("\n");
        const showDelta = ref && i !== mainIndex && ref.result.ev === r.ev;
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
    </tr>
  );
}
