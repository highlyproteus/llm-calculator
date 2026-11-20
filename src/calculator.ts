// Machines, budgets and placing models on them. Placement is whatmodel's own rank() (lib/fit.ts), so
// "fits on a 36 GB Mac" means the same thing here as on whatmodel.sh.
import { rank, type Row } from "../vendor/whatmodel/lib/fit.ts";
import { price, whereLabel } from "../vendor/whatmodel/lib/format.ts";
import type { Scored, Specs } from "../vendor/whatmodel/lib/types.ts";
import type { ModelInfo } from "./types.ts";

export type Machine =
  | { kind: "any" }
  | { kind: "apple"; ram: number }
  | { kind: "card"; ram: number; vram: number }
  | { kind: "cpu"; ram: number };

export const RAM_SIZES = [8, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192, 256, 512];
export const VRAM_SIZES = [4, 6, 8, 10, 12, 16, 20, 24, 32, 48, 80, 96];
// How far from the main model's score counts as close, in points.
export const WITHIN = [2, 5, 10, 15, 20];

export function specsOf(m: Machine): Specs | null {
  if (m.kind === "any") return null;
  if (m.kind === "card") return { ram: m.ram, vram: m.vram, gpu: "card", hw: null };
  return { ram: m.ram, vram: 0, gpu: m.kind === "apple" ? "apple" : "none", hw: null };
}

// Highest API price in USD per 1M tokens (3 input : 1 output), "local" for downloads only, "any" for no limit.
export type Budget = "any" | "local" | number;
export const maxOf = (b: Budget) => (b === "any" ? null : b === "local" ? 0 : b);

export const scoreIn = (m: ModelInfo, area: string) => (area === "overall" ? m.overall : m.areas[area]);

const scoreMap = (models: ModelInfo[], area: string) =>
  new Map(models.flatMap((m): [string, Scored][] => {
    const s = scoreIn(m, area);
    return s ? [[m.id, { id: m.id, ...s }]] : [];
  }));

// Models that run on the machine within the budget (or anywhere, without either), best first. Models with
// fewer than three results are left out, as on whatmodel.sh: one narrow test says little.
export function alternatives(models: ModelInfo[], area: string, machine: Machine, budget: Budget): Row[] {
  const specs = specsOf(machine);
  const max = maxOf(budget);
  return rank(models, scoreMap(models, area), { specs, max })
    .filter((r) => !r.thin && (specs || max !== null ? r.where !== "none" : true));
}

// How each model runs on the machine within the budget, scored on `area`; unscored and retired models included.
export function placements(models: ModelInfo[], area: string, machine: Machine, budget: Budget): Map<string, Row> {
  const rows = rank(models, scoreMap(models, area), { specs: specsOf(machine), max: maxOf(budget), retired: true, includeUnscored: true });
  return new Map(rows.map((r) => [r.id, r]));
}

export const runsHere = (r: Row | undefined) => r?.where === "local" || r?.where === "local-slow" || r?.where === "api";

// "Close to the main model": a score no more than `within` points away from its, above or below.
export const closeTo = (score: number | null | undefined, reference: number, within: number) =>
  score !== null && score !== undefined && Math.abs(score - reference) <= within;

export const hasSetup = (machine: Machine, budget: Budget) => machine.kind !== "any" || budget !== "any";

// One line on how a model runs: on the user's setup when one is set; otherwise the memory its smallest
// download needs and its API price.
export function runLabel(r: Row, setup: boolean): string {
  if (!setup) {
    const api = r.price !== null ? `API ${price(r.price)}` : r.where === "api" && "API price unknown";
    return [r.need_gb !== null && `${r.need_gb} GB download`, api].filter(Boolean).join(" · ") || whereLabel(r);
  }
  if (r.where === "local" || r.where === "local-slow") return `${r.where === "local" ? "Runs locally" : "Runs slowly"}${r.quant ? ` · ${r.quant}` : ""}${r.mem_gb !== null ? ` · ${r.mem_gb} GB` : ""}`;
  if (r.where === "api") return `API ${r.price === null ? "price unknown" : price(r.price)}`;
  if (r.where !== "none") return whereLabel(r);
  const why = [
    r.need_gb !== null && `download needs ${r.need_gb} GB`,
    r.over_budget && (r.price === null ? "API price unknown" : `API ${price(r.price)} is over budget`),
  ].filter(Boolean);
  return `✗ ${why.join("; ") || "no way to run it"}`;
}
