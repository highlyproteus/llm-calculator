// The data contract between scripts/build-data.ts (writes public/data/) and the app (reads it).
import type { Model, Scored } from "../vendor/whatmodel/lib/types.ts";

export type Score = Pick<Scored, "g" | "pm" | "n"> & { lab?: number };

// A whatmodel model trimmed to what the app shows and what whatmodel's rank() needs to place it on a
// machine or budget, plus its overall and per-area scores (each from that score's largest connected set).
export type ModelInfo = Pick<
  Model,
  "id" | "name" | "provider" | "category" | "released" | "availability" | "open_weights" | "license"
  | "params_b" | "active_b" | "context_k" | "kv" | "access" | "api" | "local"
> & {
  overall?: Score;
  areas: Record<string, Score>;
  results: number; // valid benchmark results in the per-model file
};

export type BenchInfo = {
  id: string;
  name: string;
  kind: "acc" | "elo" | "err" | "linear";
  url: string;
  chance?: number;
  unit?: string;
  direction?: "higher" | "lower";
  raw_scale_min?: number;
  raw_scale_max?: number;
  metric?: string;
  description?: string;
};

export type AreaInfo = { id: string; label: string; title: string; description: string; benchmarks: string[] };

// Who ran an evaluation (whatmodel's data/sources.json ledger), keyed by source id.
export type SourceInfo = { name: string; license: string; terms: string };

export type IndexData = {
  updated: string; // when whatmodel's data last changed
  upstream: { repo: string; commit: string };
  models: ModelInfo[];
  benches: BenchInfo[];
  areas: AreaInfo[];
  sources: Record<string, SourceInfo>;
};

// One published benchmark result, in public/data/results/<model id>.json.
export type ResultRow = {
  b: string; // benchmark id
  s: number; // score as whatmodel stores it (fractions for accuracy tests)
  by: "independent" | "lab" | "submitted";
  ev: string; // source id of the evaluator; runs by the same evaluator are comparable
  url: string; // where the number was published
  d?: string; // date
  note?: string;
};
