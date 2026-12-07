// Builds public/data/ from the whatmodel dataset in vendor/whatmodel (git submodule):
//   index.json             every language model with its overall and per-area scores, price and downloads,
//                          every benchmark, the areas and who ran each evaluation
//   results/<model>.json   that model's published benchmark results, loaded when it's compared
// Scores and areas are whatmodel's own (lib/board-data.ts), so they match whatmodel.sh.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { boardData } from "../vendor/whatmodel/lib/board-data.ts";
import { benchmarks, results, updated } from "../vendor/whatmodel/lib/data.ts";
import { modelIcon } from "../vendor/whatmodel/lib/icons.ts";
import { sourceId, sourceOf } from "../vendor/whatmodel/lib/sources.ts";
import type { Model, Scored } from "../vendor/whatmodel/lib/types.ts";
import type { AreaInfo, BenchInfo, IndexData, ModelInfo, ResultRow, Score, SourceInfo } from "../src/types.ts";

const UPSTREAM = "https://github.com/jakemanger/whatmodel";
const root = new URL("../", import.meta.url);
const out = new URL("public/data/", root);

const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;
const score = (s: Scored | undefined): Score | undefined =>
  s && { g: round(s.g, 1), pm: round(s.pm, 1), n: s.n, ...(s.lab ? { lab: s.lab } : {}) };

function upstreamCommit() {
  try {
    return execFileSync("git", ["-C", new URL("vendor/whatmodel", root).pathname, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

const board = boardData("llm");
const ids = new Set(board.models.map((m) => m.id));
// Overall and area scores come from each fit's largest connected set; other sets are on scales that
// can't be compared with it, so models only in those stay unscored here, as on whatmodel.sh.
const overall = new Map(board.sets[0].scores.map((s) => [s.id, s]));
const areaScores = (board.tasks ?? []).map((t) => ({ id: t.id, scores: new Map((t.sets[0]?.scores ?? []).map((s) => [s.id, s])) }));

// Failed runs (r.invalid) are measurements of a broken harness, not of the model.
const byModel = new Map<string, ResultRow[]>();
const sources: Record<string, SourceInfo> = {};
const benchesUsed = new Set<string>();
for (const r of results) {
  if (!ids.has(r.model) || r.invalid) continue;
  const ev = sourceId(r.source);
  if (!sources[ev]) {
    const s = sourceOf(r.source);
    sources[ev] = { name: s?.name ?? new URL(r.source).hostname, license: s?.license ?? "", terms: s?.terms_url ?? r.source };
  }
  benchesUsed.add(r.bench);
  const row: ResultRow = { b: r.bench, s: Number(r.score.toPrecision(6)), by: r.by, ev, url: r.source };
  if (r.date) row.d = r.date;
  if (r.note) row.note = r.note;
  byModel.set(r.model, [...(byModel.get(r.model) ?? []), row]);
}

const hfRepo = (url: string | undefined) => url?.match(/^https:\/\/huggingface\.co\/([^/?#]+\/[^/?#]+)/)?.[1];

const trimModel = (m: Model): ModelInfo => {
  const info: ModelInfo = {
    id: m.id, name: m.name, provider: m.provider, open_weights: m.open_weights, repo: hfRepo(m.model_repo),
    released: m.released, availability: m.availability, license: m.license, params_b: m.params_b,
    active_b: m.active_b, context_k: m.context_k, kv: m.kv, access: m.access, icon: modelIcon(m),
    overall: score(overall.get(m.id)),
    areas: Object.fromEntries(areaScores.flatMap((a) => { const s = score(a.scores.get(m.id)); return s ? [[a.id, s]] : []; })),
    results: byModel.get(m.id)?.length ?? 0,
  };
  if (m.api) {
    const { url, provider, price_in, price_out } = m.api;
    info.api = { url, provider, price_in, price_out };
  }
  if (m.local?.variants.length) {
    info.local = {
      variants: m.local.variants.map(({ quant, gb, gb_estimated, cmd, platform, needs, offload, split }) =>
        ({ quant, gb, gb_estimated, cmd, platform, needs, offload, split })),
    };
  }
  return JSON.parse(JSON.stringify(info)); // drop undefined fields
};

const benches: BenchInfo[] = benchmarks
  .filter((b) => benchesUsed.has(b.id))
  .map((b) => {
    const description = "description" in b && typeof b.description === "string" ? b.description : undefined;
    return JSON.parse(JSON.stringify({
      id: b.id, name: b.name, kind: b.kind, url: b.url, chance: b.chance, unit: b.unit, direction: b.direction,
      raw_scale_min: b.raw_scale_min, raw_scale_max: b.raw_scale_max, metric: b.metric,
      description: description && description.length > 600 ? `${description.slice(0, 597)}…` : description,
    }));
  });

// whatmodel's titles are page headings ("AI models for agents"); a column of them reads better as "Agent tasks".
const areas: AreaInfo[] = (board.tasks ?? []).map(({ id, label, description, benchmarks }) =>
  ({ id, label, title: label[0].toUpperCase() + label.slice(1), description, benchmarks }));

// A model's own repo wins over a download that happens to be listed under two models.
const hf: Record<string, string> = {};
for (const m of board.models) {
  const own = hfRepo(m.model_repo);
  if (own) hf[own.toLowerCase()] = m.id;
}
for (const m of board.models) {
  for (const v of m.local?.variants ?? []) {
    const repo = hfRepo(v.source)?.toLowerCase();
    if (repo && !(repo in hf)) hf[repo] = m.id;
  }
}

const index: IndexData = {
  updated,
  upstream: { repo: UPSTREAM, commit: upstreamCommit() },
  models: board.models.map(trimModel),
  benches,
  areas,
  sources,
  hf,
};

rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("results/", out), { recursive: true });
writeFileSync(new URL("index.json", out), JSON.stringify(index));
for (const [id, rows] of byModel) writeFileSync(new URL(`results/${id}.json`, out), JSON.stringify(rows));
// Maker logos the models use (whatmodel's icons/providers/, trademarks of their owners: DATA-LICENSE.md).
mkdirSync(new URL("icons/providers/", out), { recursive: true });
for (const icon of new Set(index.models.flatMap((m) => (m.icon ? [m.icon] : [])))) {
  copyFileSync(new URL(`vendor/whatmodel/icons/${icon}.png`, root), new URL(`icons/${icon}.png`, out));
}
// The licence notices travel with the data and the bundled whatmodel code (DATA-LICENSE.md).
copyFileSync(new URL("DATA-LICENSE.md", root), new URL("DATA-LICENSE.md", out));
copyFileSync(new URL("vendor/whatmodel/LICENSE", root), new URL("LICENSE-whatmodel.txt", out));

const scored = index.models.filter((m) => m.overall).length;
console.log(`public/data: ${index.models.length} models (${scored} scored), ${benches.length} benchmarks, ` +
  `${[...byModel.values()].reduce((n, r) => n + r.length, 0)} results, whatmodel ${index.upstream.commit.slice(0, 7)} (${updated})`);
