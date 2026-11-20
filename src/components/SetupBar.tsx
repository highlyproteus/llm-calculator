import { useMemo, useState } from "react";
import { defaultDir, sortRows, type Sort } from "../../vendor/whatmodel/lib/fit.ts";
import { describeSpecs } from "../../vendor/whatmodel/lib/format.ts";
import { alternatives, closeTo, hasSetup, RAM_SIZES, runLabel, scoreIn, specsOf, VRAM_SIZES, WITHIN, type Budget, type Machine } from "../calculator.ts";
import type { State } from "../url.ts";
import type { IndexData, ModelInfo } from "../types.ts";

type Props = {
  data: IndexData;
  state: State;
  update: (patch: Partial<State>) => void;
  main: ModelInfo | null;
  full: boolean;
  onAdd: (id: string) => void;
  onSeeAll: () => void;
};

const BUDGETS: [Budget, string][] = [
  ["any", "Any price"],
  ["local", "Free: run it locally"],
  ...[0.25, 0.5, 1, 2, 5, 10].map((p): [Budget, string] => [p, `Up to $${p} / 1M tokens`]),
];
const SUGGESTIONS = 6;
const ORDERS: [Sort, string][] = [["score", "best score first"], ["where", "cheapest first"], ["ram", "smallest download first"]];

// Your machine and budget, and the models within reach of the main model on them.
export function SetupBar({ data, state, update, main, full, onAdd, onSeeAll }: Props) {
  const { machine, budget, area, within } = state;
  const [order, setOrder] = useState<Sort>("score");
  const setup = hasSetup(machine, budget);
  const specs = specsOf(machine);
  const reference = main ? scoreIn(main, area) : undefined;
  const matches = useMemo(() => {
    if (!reference) return [];
    const rows = alternatives(data.models, area, machine, budget)
      .filter((r) => closeTo(r.score, reference.g, within) && !state.models.includes(r.id));
    return order === "score" ? rows : sortRows(rows, order, defaultDir(order, rows));
  }, [data.models, area, machine, budget, reference, within, state.models, order]);
  const areaName = area === "overall" ? "overall" : data.areas.find((a) => a.id === area)?.label ?? area;

  const setMachine = (kind: Machine["kind"]) => {
    const ram = machine.kind === "any" ? 32 : machine.ram;
    update({ machine: kind === "any" ? { kind } : kind === "card" ? { kind, ram, vram: machine.kind === "card" ? machine.vram : 12 } : { kind, ram } });
  };

  return (
    <section className="panel setup" aria-label="Your setup and suggested models">
      <div className="setup-row">
        <span className="row-label">Your setup</span>
        <select aria-label="Machine" value={machine.kind} onChange={(e) => setMachine(e.target.value as Machine["kind"])}>
          <option value="any">Any machine</option>
          <option value="apple">Mac (Apple Silicon)</option>
          <option value="card">PC with a graphics card</option>
          <option value="cpu">PC without a graphics card</option>
        </select>
        {machine.kind !== "any" && (
          <select aria-label={machine.kind === "apple" ? "Unified memory" : "System RAM"} value={machine.ram}
            onChange={(e) => update({ machine: { ...machine, ram: Number(e.target.value) } })}>
            {RAM_SIZES.map((gb) => <option key={gb} value={gb}>{gb} GB {machine.kind === "apple" ? "memory" : "RAM"}</option>)}
          </select>
        )}
        {machine.kind === "card" && (
          <select aria-label="Graphics card memory" value={machine.vram} onChange={(e) => update({ machine: { ...machine, vram: Number(e.target.value) } })}>
            {VRAM_SIZES.map((gb) => <option key={gb} value={gb}>{gb} GB graphics card</option>)}
          </select>
        )}
        <select aria-label="Budget" value={String(budget)} onChange={(e) => {
          const v = e.target.value;
          update({ budget: v === "any" || v === "local" ? v : Number(v) });
        }}>
          {BUDGETS.map(([b, label]) => <option key={String(b)} value={String(b)}>{label}</option>)}
        </select>
        {specs && <span className="hint">{describeSpecs(specs)}</span>}
      </div>

      {main && (
        <div className="suggest">
          <p className="suggest-head">
            <span className="row-label">Close to {main.name}</span>
            <span>
              Models scoring within{" "}
              <select aria-label="Points from the main model" value={within} onChange={(e) => update({ within: Number(e.target.value) })}>
                {WITHIN.map((w) => <option key={w} value={w}>±{w} points</option>)}
              </select>{" "}
              of its{" "}
              <select aria-label="Score to compare" value={area} onChange={(e) => update({ area: e.target.value })}>
                <option value="overall">overall</option>
                {data.areas.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>{" "}
              score{reference ? ` (${reference.g.toFixed(1)})` : ""}{setup ? " that run on your setup" : ""},{" "}
              <select aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value as Sort)}>
                {ORDERS.map(([o, label]) => <option key={o} value={o}>{label}</option>)}
              </select>
            </span>
          </p>
          {!reference ? (
            <p className="hint">{main.name} has no {areaName} score yet, so there's nothing to measure against. Try another score.</p>
          ) : matches.length === 0 ? (
            <p className="hint">Nothing within ±{within} points{setup ? " on your setup" : ""}. Widen the range{setup ? ", or try more memory or a higher budget" : ""}.</p>
          ) : (
            <ul className="suggestions-row">
              {matches.slice(0, SUGGESTIONS).map((r) => {
                const delta = r.score! - reference.g;
                return (
                  <li key={r.id}>
                    <button type="button" className="suggestion" disabled={full} onClick={() => onAdd(r.id)}
                      title={full ? "Six models at most: remove one first" : `Add ${r.name} to the comparison`}>
                      <span className="sg-name">{r.name}</span>
                      <span className="sg-score">
                        <strong>{r.score!.toFixed(1)}</strong>{" "}
                        <span className={delta >= 0 ? "up" : "down"}>{delta >= 0 ? "+" : "−"}{Math.abs(delta).toFixed(1)}</span>
                      </span>
                      <span className="sg-run">{runLabel(r, setup)}</span>
                      <span className="sg-add" aria-hidden="true">+ Add</span>
                    </button>
                  </li>
                );
              })}
              <li>
                <button type="button" className="see-all" onClick={onSeeAll}>
                  {matches.length > SUGGESTIONS ? `See all ${matches.length}` : "Browse all models"} →
                </button>
              </li>
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
