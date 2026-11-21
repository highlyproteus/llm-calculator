import { test } from "node:test";
import assert from "node:assert/strict";
import { baseModels, evalRows, modelFor, type HubModel } from "./hf.ts";
import { formatDelta, formatScore } from "./compare.ts";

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
  const swe = benches[0];
  assert.equal(formatScore(swe, 61.7), "61.7");
  assert.equal(formatDelta(swe, 58.25, 61.7), "−3.45");
});

test("eval entries without a numeric value are skipped", () => {
  const bad = { data: { dataset: { id: "x/y" }, value: "n/a" } } as unknown as Parameters<typeof evalRows>[1][number];
  assert.deepEqual(evalRows("a/b", [bad]).rows, []);
});
