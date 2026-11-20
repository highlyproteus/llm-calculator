// Machines, budgets and placing models on them. Placement is whatmodel's own rank() (lib/fit.ts), so
// "fits on a 36 GB Mac" means the same thing here as on whatmodel.sh.
import { defaultDir, rank, sortRows, type Row, type Sort } from "../vendor/whatmodel/lib/fit.ts";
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

export const scoreIn = (m: ModelInfo, area: string) => (area === "overall" ? m.overall : m.areas[area]);

const scoreMap = (models: ModelInfo[], area: string) =>
  new Map(models.flatMap((m): [string, Scored][] => {
    const s = scoreIn(m, area);
    return s ? [[m.id, { id: m.id, ...s }]] : [];
  }));

// Every model that runs on the machine within the budget, best first. Without a machine or budget,
// every model that can still be run somewhere. Models with fewer than three results are left out unless
// asked for, as on whatmodel.sh: one narrow test says little.
export function alternatives(models: ModelInfo[], area: string, machine: Machine, budget: Budget, { thin = false, sort = "score" as Sort } = {}): Row[] {
  const specs = specsOf(machine);
  const max = maxOf(budget);
  const rows = rank(models, scoreMap(models, area), { specs, max })
    .filter((r) => (thin || !r.thin) && (specs || max !== null ? r.where !== "none" : true));
  return sort === "score" ? rows : sortRows(rows, sort, defaultDir(sort, rows));
}

// How each selected model runs on the machine within the budget, whether or not it has a score.
export function placements(selected: ModelInfo[], machine: Machine, budget: Budget): Map<string, Row> {
  const rows = rank(selected, scoreMap(selected, "overall"), { specs: specsOf(machine), max: maxOf(budget), retired: true, includeUnscored: true });
  return new Map(rows.map((r) => [r.id, r]));
}
