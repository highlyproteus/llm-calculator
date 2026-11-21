import { test } from "node:test";
import assert from "node:assert/strict";
import { baseModels, evalRows, modelFor, type HubModel } from "./hf.ts";
import { benchRow, deltaShown, formatScore, tally } from "./compare.ts";

test("a quantized repo leads back to the benchmarked model it was made from", () => {
  const unsloth: HubModel = {
    id: "unsloth/Qwen3.8-27B-GGUF",
    cardData: { base_model: ["Qwen/Qwen3.8-27B"] },
    tags: ["gguf", "base_model:Qwen/Qwen3.8-27B", "base_model:quantized:Qwen/Qwen3.8-27B"],
  };
  assert.deepEqual(baseModels(unsloth), ["Qwen/Qwen3.8-27B"]);
  const map = { "qwen/qwen3.8-27b": "qwen3-8-27b" };
  assert.equal(modelFor(unsloth.id, baseModels(unsloth), map), "qwen3-8-27b");
  assert.equal(modelFor("someone/unrelated", [], map), undefined);
});

test("a repo's eval results keep their published values and who reported them", () => {
  const { rows, benches } = evalRows("Qwen/Qwen3.8-27B", [
    { data: { dataset: { id: "ScaleAI/SWE-bench_Pro", task_id: "SWE_Bench_Pro" }, value: 61.7, source: { url: "https://huggingface.co/Qwen/Qwen3.8-27B", name: "Qwen3.8-27B model card" } } },
    { data: { dataset: { id: "harborframework/terminal-bench", task_id: "terminalbench_4" }, value: 5.6, source: { url: "https://artificialanalysis.ai/x", name: "AA leaderboard", user: "ArtificialAnalysis" } } },
    { verified: true, data: { dataset: { id: "cais/hle" }, value: 0.31 } },
  ]);
  assert.deepEqual(rows.map((r) => [r.b, r.s, r.by]), [
    ["hf:ScaleAI/SWE-bench_Pro#SWE_Bench_Pro", 61.7, "lab"],
    ["hf:harborframework/terminal-bench#terminalbench_4", 5.6, "submitted"],
    ["hf:cais/hle", 0.31, "independent"],
  ]);
  assert.deepEqual(benches.map((b) => b.name), ["SWE-bench_Pro", "terminal-bench (terminalbench_4)", "hle"]);
  assert.equal(formatScore(benches[0], 61.7), "61.7");
});

test("Hub rows are shown as published but never ranked: no winner, no wins, no difference from the main model", () => {
  // Two repos citing the same source label, values on what may be different scales.
  const source = { url: "https://example.com/board", name: "Same leaderboard" };
  const a = evalRows("org/a", [{ data: { dataset: { id: "x/bench" }, value: 61.7, source } }]);
  const b = evalRows("org/b", [{ data: { dataset: { id: "x/bench" }, value: 0.58, source } }]);
  const row = benchRow(a.benches[0], [a.rows, b.rows]);
  assert.deepEqual(row.cells.map((c) => c?.result.s), [61.7, 0.58]);
  assert.deepEqual(row.winners, []);
  assert.equal(row.mixed, false);
  assert.equal(deltaShown(row, 1), false);
  assert.deepEqual(tally([row], 2).wins, [0, 0]);
});

test("eval entries without a numeric value are skipped", () => {
  const bad = { data: { dataset: { id: "x/y" }, value: "n/a" } } as unknown as Parameters<typeof evalRows>[1][number];
  assert.deepEqual(evalRows("a/b", [bad]).rows, []);
});
