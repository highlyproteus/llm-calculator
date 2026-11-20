// Everything on screen lives in the URL, so a comparison can be shared as a link.
import { MAX_MODELS } from "./compare.ts";
import type { Budget, Machine } from "./calculator.ts";

export type State = {
  models: string[]; // the first is the main model, the one the others are measured against
  machine: Machine;
  budget: Budget;
  area: string; // "overall" or an area id: what suggestions and the model list are scored on
  within: number; // suggestions may score this many points below the main model
  coverage: "any" | "two" | "all"; // which benchmarks to list: any result, two or more models, every selected model
  independentOnly: boolean;
};

export const DEFAULT_MODELS = ["claude-opus-4-5", "qwen3-8-27b", "gemma-4-31b", "qwen3-6-35b-a3b"];

const positive = (v: string | null) => (v !== null && Number(v) > 0 ? Number(v) : null);

export function parseState(search: string, known: Set<string>): State {
  const q = new URLSearchParams(search);
  const listed = q.get("m")?.split(",").filter((id) => known.has(id));
  const unique = [...new Set(listed ?? DEFAULT_MODELS.filter((id) => known.has(id)))];
  // Older links named the main model separately; it now leads the list.
  const main = q.get("main");
  const models = (main && unique.includes(main) ? [main, ...unique.filter((id) => id !== main)] : unique).slice(0, MAX_MODELS);

  const ram = positive(q.get("ram")) ?? 32;
  const gpu = q.get("gpu");
  const machine: Machine =
    gpu === "apple" ? { kind: "apple", ram }
    : gpu === "card" ? { kind: "card", ram, vram: positive(q.get("vram")) ?? 12 }
    : gpu === "cpu" ? { kind: "cpu", ram }
    : { kind: "any" };

  const max = q.get("max");
  const budget: Budget = max === "local" ? "local" : max !== null && Number(max) > 0 ? Number(max) : "any";
  const coverage = q.get("cov");
  const within = q.get("within");

  return {
    models,
    machine,
    budget,
    area: q.get("area") ?? "overall",
    within: within !== null && Number(within) >= 0 ? Number(within) : 5,
    coverage: coverage === "any" || coverage === "all" ? coverage : "two",
    independentOnly: q.get("ind") === "1",
  };
}

export function stateQuery(s: State): string {
  const q = new URLSearchParams();
  q.set("m", s.models.join(","));
  if (s.machine.kind !== "any") {
    q.set("gpu", s.machine.kind);
    q.set("ram", String(s.machine.ram));
    if (s.machine.kind === "card") q.set("vram", String(s.machine.vram));
  }
  if (s.budget !== "any") q.set("max", String(s.budget));
  if (s.area !== "overall") q.set("area", s.area);
  if (s.within !== 5) q.set("within", String(s.within));
  if (s.coverage !== "two") q.set("cov", s.coverage);
  if (s.independentOnly) q.set("ind", "1");
  return q.toString().replaceAll("%2C", ",");
}
