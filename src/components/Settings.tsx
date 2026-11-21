import { describeSpecs } from "../../vendor/whatmodel/lib/format.ts";
import { RAM_SIZES, specsOf, VRAM_SIZES, type Budget, type Machine } from "../calculator.ts";
import type { State } from "../url.ts";

type Props = {
  state: State;
  update: (patch: Partial<State>) => void;
  filter: string;
  setFilter: (filter: string) => void;
};

const BUDGETS: [Budget, string][] = [
  ["any", "Any price"],
  ["local", "Free: run it locally"],
  ...[0.25, 0.5, 1, 2, 5, 10].map((p): [Budget, string] => [p, `Up to $${p} / 1M tokens`]),
];

// Everything that changes what the table shows, out of the way until it's needed.
export function Settings({ state, update, filter, setFilter }: Props) {
  const { machine, budget } = state;
  const specs = specsOf(machine);
  const setMachine = (kind: Machine["kind"]) => {
    const ram = machine.kind === "any" ? 32 : machine.ram;
    update({ machine: kind === "any" ? { kind } : kind === "card" ? { kind, ram, vram: machine.kind === "card" ? machine.vram : 12 } : { kind, ram } });
  };

  return (
    <div className="settings" id="settings">
      <fieldset>
        <legend>Your setup</legend>
        <p className="hint">Used for the "On your setup" row and the model list's "runs on my setup" option.</p>
        <div className="settings-row">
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
        </div>
        {specs && <p className="hint">{describeSpecs(specs)}</p>}
      </fieldset>

      <fieldset>
        <legend>Benchmarks</legend>
        <div className="settings-row">
          <select aria-label="Which benchmarks to list" value={state.coverage} onChange={(e) => update({ coverage: e.target.value as State["coverage"] })}>
            <option value="two">Ones two or more of these models ran</option>
            <option value="all">Ones every one of these models ran</option>
            <option value="any">Every benchmark any of them ran</option>
          </select>
          <input type="search" value={filter} placeholder="Find a benchmark" aria-label="Find a benchmark" onChange={(e) => setFilter(e.target.value)} />
        </div>
        <label className="check">
          <input type="checkbox" checked={state.independentOnly} onChange={(e) => update({ independentOnly: e.target.checked })} />
          Independent results only (hide numbers reported by a model's maker or submitted by the community)
        </label>
      </fieldset>

      <fieldset>
        <legend>Reading the table</legend>
        <ul className="legend">
          <li><span className="swatch" />Green: best in the row.</li>
          <li>Click an area to see the benchmarks behind its score.</li>
          <li><i>Italic</i>: tested by someone other than the rest of the row, so not ranked.</li>
          <li>°: reported by the model's maker or submitted by the community.</li>
          <li>Hover a number for its source; click it to open the source.</li>
        </ul>
      </fieldset>
    </div>
  );
}
