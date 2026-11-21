// Lining up the selected models benchmark by benchmark: which result each model shows, which results
// can be compared, and who wins. Pure functions, no React, so tests can run them under node --test.
import type { AreaInfo, BenchInfo, ResultRow } from "./types.ts";

export const MAX_MODELS = 6;

export const higherIsBetter = (b: BenchInfo) => b.kind !== "err" && b.direction !== "lower";

// The number as it was published: accuracy as a percentage, judge scales restored, Elo, linear measurements and
// Hugging Face results as they are.
export function displayValue(b: BenchInfo, s: number) {
  if (b.kind === "elo" || b.kind === "linear") return s;
  if (b.raw_scale_min !== undefined && b.raw_scale_max !== undefined) return b.raw_scale_min + s * (b.raw_scale_max - b.raw_scale_min);
  return s * 100;
}

const decimals = (b: BenchInfo) =>
  b.kind === "elo" ? 0 : b.published || (b.raw_scale_min !== undefined && b.raw_scale_max !== undefined) ? 2 : b.kind === "linear" ? 3 : 1;

// Hugging Face values keep only the digits they were published with (61.7, not 61.70).
const shown = (b: BenchInfo, v: number) => (b.published ? String(Number(v.toFixed(decimals(b)))) : v.toFixed(decimals(b)));

export function formatScore(b: BenchInfo, s: number) {
  const v = shown(b, displayValue(b, s));
  return (b.kind === "acc" && b.raw_scale_max === undefined) || b.kind === "err" ? `${v}%` : v;
}

export function formatDelta(b: BenchInfo, s: number, reference: number) {
  const d = displayValue(b, s) - displayValue(b, reference);
  const v = shown(b, Math.abs(d));
  if (Number(v) === 0) return "±0";
  return `${d > 0 ? "+" : "−"}${v}`;
}

export type Cell = {
  result: ResultRow;
  comparable: boolean; // from the row's shared evaluator, so it can be ranked against the others
  others: number; // further results for this model and benchmark that aren't shown
};

export type BenchRow = {
  bench: BenchInfo;
  cells: (Cell | undefined)[]; // one per selected model, in selection order
  shared?: string; // the evaluator that ran this benchmark on the most selected models, when that's two or more
  mixed: boolean; // results from different evaluators, none shared by two models: shown, never ranked
  winners: number[]; // indices of the best results from the shared evaluator; empty without one
  covered: number; // selected models with a result
};

// Results from the same evaluator share a harness, settings and judge, so they are the ones to compare:
// a lab's own SWE-bench number and an independent rerun of it are different measurements.
// For each benchmark: take the evaluator that covers the most selected models (preferring independent
// ones), show each model's result from it, and fall back to the model's best other result. Only results
// from that evaluator are ranked; a row without one has no winner.
// Hugging Face rows are never ranked: their source is a label the submitter typed, and their unit and
// direction are unknown, so a shared label proves nothing about the harness. They're shown as published.
export function benchRow(bench: BenchInfo, perModel: ResultRow[][]): BenchRow {
  const byEvaluator = new Map<string, { models: Set<number>; independent: number }>();
  perModel.forEach((rs, i) => {
    for (const r of rs) {
      const e = byEvaluator.get(r.ev) ?? { models: new Set(), independent: 0 };
      e.models.add(i);
      if (r.by === "independent") e.independent++;
      byEvaluator.set(r.ev, e);
    }
  });
  const [top] = [...byEvaluator].sort(([a, x], [b, y]) =>
    y.models.size - x.models.size || y.independent - x.independent || a.localeCompare(b));
  const shared = !bench.published && top && top[1].models.size >= 2 ? top[0] : undefined;

  // Independent before self-reported, then the latest.
  const preference = (x: ResultRow, y: ResultRow) =>
    Number(y.by === "independent") - Number(x.by === "independent") || (y.d ?? "").localeCompare(x.d ?? "");
  const cells = perModel.map((rs): Cell | undefined => {
    if (!rs.length) return undefined;
    const fromShared = shared ? rs.filter((r) => r.ev === shared).sort(preference) : [];
    const result = fromShared[0] ?? [...rs].sort(preference)[0];
    return { result, comparable: result.ev === shared, others: rs.length - 1 };
  });

  const present = cells.filter((c) => c !== undefined);
  const winners = best(cells.map((c) => (c?.comparable ? c.result.s : undefined)), !higherIsBetter(bench));
  const mixed = !bench.published && !shared && new Set(present.map((c) => c.result.ev)).size > 1;
  return { bench, cells, shared, mixed, winners, covered: present.length };
}

// Whether a cell can show its difference from the main model: both results ranked, from the same evaluator.
export const deltaShown = (row: BenchRow, i: number) =>
  i > 0 && !!row.shared && !!row.cells[0]?.comparable && !!row.cells[i]?.comparable;

export type Group = { area: AreaInfo | null; rows: BenchRow[] };

export type RowOptions = {
  minCovered: number; // hide benchmarks fewer selected models have results on
  independentOnly: boolean;
};

// Every benchmark any selected model has a result on, grouped by area (a benchmark in several areas is
// listed under the first), most widely covered first. Benchmarks in no area go in a last "other" group.
export function groups(
  benches: Map<string, BenchInfo>, areas: AreaInfo[], perModel: ResultRow[][], { minCovered, independentOnly }: RowOptions,
  main = 0,
): Group[] {
  const filtered = perModel.map((rs) => (independentOnly ? rs.filter((r) => r.by === "independent") : rs));
  const ids = new Set(filtered.flatMap((rs) => rs.map((r) => r.b)));
  const areaOf = new Map<string, AreaInfo>();
  for (const a of areas) for (const b of a.benchmarks) if (!areaOf.has(b)) areaOf.set(b, a);

  const rows = [...ids].flatMap((id) => {
    const bench = benches.get(id);
    if (!bench) return [];
    const row = benchRow(bench, filtered.map((rs) => rs.filter((r) => r.b === id)));
    return row.covered >= minCovered ? [row] : [];
  });
  rows.sort((x, y) => y.covered - x.covered || Number(!!y.cells[main]) - Number(!!x.cells[main]) || x.bench.name.localeCompare(y.bench.name));

  const out: Group[] = [...areas.map((area) => ({ area, rows: [] as BenchRow[] })), { area: null, rows: [] }];
  for (const row of rows) {
    const area = areaOf.get(row.bench.id);
    out[area ? areas.indexOf(area) : areas.length].rows.push(row);
  }
  return out.filter((g) => g.rows.length);
}

// Per model: benchmarks won and benchmarks it could be ranked on (two or more results from the shared evaluator).
export function tally(rows: BenchRow[], count: number) {
  const wins = Array(count).fill(0), contested = Array(count).fill(0);
  for (const row of rows) {
    if (!row.winners.length) continue;
    row.cells.forEach((c, i) => {
      if (c?.comparable) contested[i]++;
    });
    for (const i of row.winners) wins[i]++;
  }
  return { wins, contested };
}

// Indices of the best value (the highest, or the lowest when `lower`); empty when fewer than two models have one.
export function best(values: (number | null | undefined)[], lower = false) {
  const present = values.flatMap((v, i) => (v === null || v === undefined ? [] : [{ v: lower ? -v : v, i }]));
  if (present.length < 2) return [];
  const top = Math.max(...present.map((p) => p.v));
  return present.filter((p) => p.v === top).map((p) => p.i);
}
