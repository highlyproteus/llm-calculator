import { test } from "node:test";
import assert from "node:assert/strict";
import { benchRow, formatDelta, formatScore, groups, tally } from "./compare.ts";
import type { AreaInfo, BenchInfo, ResultRow } from "./types.ts";

const acc: BenchInfo = { id: "swe", name: "SWE-bench Verified", kind: "acc", url: "https://example.com" };
const wer: BenchInfo = { id: "wer", name: "WER", kind: "err", url: "https://example.com" };
const judge: BenchInfo = { id: "judge", name: "Judge 1-10", kind: "acc", url: "https://example.com", raw_scale_min: 1, raw_scale_max: 10 };

const r = (b: string, s: number, ev: string, by: ResultRow["by"] = "independent", d?: string): ResultRow =>
  ({ b, s, ev, by, url: `https://${ev}.example/${b}`, d });

test("a lower-is-better benchmark is won by the lowest result", () => {
  const row = benchRow(wer, [[r("wer", 0.12, "e")], [r("wer", 0.08, "e")], [r("wer", 0.2, "e")]]);
  assert.deepEqual(row.winners, [1]);
});

test("only results from the shared evaluator compete; a higher self-reported number elsewhere does not win", () => {
  const row = benchRow(acc, [
    [r("swe", 0.77, "epoch")],
    [r("swe", 0.7, "epoch")],
    [r("swe", 0.9, "lab-card", "lab")],
  ]);
  assert.equal(row.shared, "epoch");
  assert.deepEqual(row.winners, [0]);
  assert.equal(row.cells[2]?.comparable, false);
  assert.deepEqual(tally([row], 3), { wins: [1, 0, 0], contested: [1, 1, 0] });
});

test("a model's result from the shared evaluator is shown instead of its own lab's number", () => {
  const row = benchRow(acc, [
    [r("swe", 0.8, "lab-card", "lab", "2026-05-01"), r("swe", 0.74, "epoch", "independent", "2026-01-01")],
    [r("swe", 0.7, "epoch")],
  ]);
  assert.equal(row.cells[0]?.result.ev, "epoch");
  assert.equal(row.cells[0]?.others, 1);
  assert.deepEqual(row.winners, [0]);
});

test("results from different evaluators with nothing shared are flagged as mixed and not ranked", () => {
  const row = benchRow(acc, [[r("swe", 0.8, "a")], [r("swe", 0.7, "b")]]);
  assert.equal(row.shared, undefined);
  assert.equal(row.mixed, true);
  assert.deepEqual(row.winners, []);
  assert.deepEqual(tally([row], 2), { wins: [0, 0], contested: [0, 0] });
});

test("a single result has nothing to beat", () => {
  const row = benchRow(acc, [[r("swe", 0.8, "a")], []]);
  assert.deepEqual(row.winners, []);
  assert.equal(row.covered, 1);
});

test("benchmarks outside every area are grouped last; coverage and independence filters apply", () => {
  const areas: AreaInfo[] = [{ id: "coding", label: "coding", title: "Coding", description: "", benchmarks: ["swe"] }];
  const benches = new Map([acc, wer, judge].map((b) => [b.id, b]));
  const perModel = [
    [r("swe", 0.7, "e"), r("wer", 0.1, "e"), r("judge", 0.5, "lab", "lab")],
    [r("swe", 0.6, "e"), r("wer", 0.2, "e"), r("judge", 0.6, "lab", "lab")],
    [r("swe", 0.5, "e")],
  ];
  const all = groups(benches, areas, perModel, { minCovered: 2, independentOnly: false });
  assert.deepEqual(all.map((g) => [g.area?.id ?? "other", g.rows.map((x) => x.bench.id)]), [["coding", ["swe"]], ["other", ["judge", "wer"]]]);
  const independent = groups(benches, areas, perModel, { minCovered: 3, independentOnly: true });
  assert.deepEqual(independent.map((g) => g.rows.map((x) => x.bench.id)), [["swe"]]);
});

test("scores are shown as published", () => {
  assert.equal(formatScore(acc, 0.76653), "76.7%");
  assert.equal(formatScore(judge, 0.5), "5.50");
  assert.equal(formatDelta(acc, 0.7, 0.75), "−5.0");
  assert.equal(formatDelta(judge, 0.6, 0.5), "+0.90");
});
