import assert from "node:assert/strict";
import { test } from "node:test";
import { listedModel, listings, type OpenRouterModel } from "./openrouter.ts";

const model = (over: Partial<OpenRouterModel>): OpenRouterModel => ({
  id: "z-ai/glm-5.4", name: "Z.ai: GLM 5.4", created: 1796186836, context_length: 1048576,
  architecture: { output_modalities: ["text"] }, pricing: { prompt: "0.0000014", completion: "0.0000044" }, ...over,
});

test("a listing carries per-million prices, blended 3 input to 1 output", () => {
  const [l] = listings([model({ hugging_face_id: "zai-org/GLM-5.4", is_open_weight: true })]);
  assert.deepEqual(
    { name: l.name, provider: l.provider, author: l.author, price_in: l.price_in, price_out: l.price_out, context_k: l.context_k, open: l.open },
    { name: "GLM 5.4", provider: "Z.ai", author: "zai-org", price_in: 1.4, price_out: 4.4, context_k: 1049, open: true },
  );
  assert.ok(Math.abs(l.price! - 2.15) < 1e-9);
});

test("variants, routers and models that don't write text are not listed", () => {
  const out = listings([
    model({ id: "z-ai/glm-5.4:batch" }),
    model({ id: "openrouter/auto" }),
    model({ id: "google/some-image-model", architecture: { output_modalities: ["image"] } }),
    model({}),
  ]);
  assert.deepEqual(out.map((l) => l.id), ["z-ai/glm-5.4"]);
});

test("a price that varies is unknown, not negative", () => {
  const [l] = listings([model({ pricing: { prompt: "-1", completion: "-1" } })]);
  assert.equal(l.price, null);
  assert.equal(l.price_in, undefined);
});

test("a listing whatmodel already benchmarks leads to that model", () => {
  const known = new Set(["claude-opus-4-5", "qwen3-8-27b"]);
  const hf = { "qwen/qwen3.8-27b": "qwen3-8-27b" };
  const [opus, qwen, glm] = listings([
    model({ id: "anthropic/claude-opus-4.5", name: "Anthropic: Claude Opus 4.5" }),
    model({ id: "qwen/qwen-3.8-27b-it", name: "Qwen: Qwen3.8 27B", hugging_face_id: "Qwen/Qwen3.8-27B" }),
    model({}),
  ]);
  assert.equal(listedModel(opus, hf, known), "claude-opus-4-5"); // by name
  assert.equal(listedModel(qwen, hf, known), "qwen3-8-27b"); // by its Hugging Face repo, though the names differ
  assert.equal(listedModel(glm, hf, known), undefined);
});
