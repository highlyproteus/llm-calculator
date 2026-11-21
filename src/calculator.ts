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

export function specsOf(m: Machine): Specs | null {
  if (m.kind === "any") return null;
  if (m.kind === "card") return { ram: m.ram, vram: m.vram, gpu: "card", hw: null };
  return { ram: m.ram, vram: 0, gpu: m.kind === "apple" ? "apple" : "none", hw: null };
}

// Highest API price in USD per 1M tokens (3 input : 1 output), "local" for downloads only, "any" for no limit.
export type Budget = "any" | "local" | number;
export const maxOf = (b: Budget) => (b === "any" ? null : b === "local" ? 0 : b);

// How each model runs on the machine within the budget, with its overall score; unscored and retired models included.
export function placements(models: ModelInfo[], machine: Machine, budget: Budget): Map<string, Row> {
  const scores = new Map(models.flatMap((m): [string, Scored][] => (m.overall ? [[m.id, { id: m.id, ...m.overall }]] : [])));
  const rows = rank(models, scores, { specs: specsOf(machine), max: maxOf(budget), retired: true, includeUnscored: true });
  return new Map(rows.map((r) => [r.id, r]));
}

export const runsHere = (r: Row | undefined) => r?.where === "local" || r?.where === "local-slow" || r?.where === "api";

export const hasSetup = (machine: Machine, budget: Budget) => machine.kind !== "any" || budget !== "any";

// A short description of the setup ("Mac · 36 GB · run locally"); empty when nothing is set.
export function setupSummary(machine: Machine, budget: Budget) {
  return [
    machine.kind === "apple" ? `Mac · ${machine.ram} GB`
      : machine.kind === "card" ? `PC · ${machine.vram} GB GPU · ${machine.ram} GB RAM`
      : machine.kind === "cpu" ? `PC · ${machine.ram} GB RAM, no GPU` : "",
    budget === "local" ? "run locally" : typeof budget === "number" ? `up to $${budget}/1M tokens` : "",
  ].filter(Boolean).join(" · ");
}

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
