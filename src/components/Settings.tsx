import { useEffect, useRef } from "react";
import { describeSpecs } from "../../vendor/whatmodel/lib/format.ts";
import { RAM_SIZES, specsOf, VRAM_SIZES, type Budget, type Machine } from "../calculator.ts";
import type { State } from "../url.ts";

type Props = {
  state: State;
  update: (patch: Partial<State>) => void;
  onClose: () => void;
};

const BUDGETS: [Budget, string][] = [
  ["any", "Any price"],
  ["local", "Free: run it locally"],
  ...[0.25, 0.5, 1, 2, 5, 10].map((p): [Budget, string] => [p, `Up to $${p} / 1M tokens`]),
];

const COVERAGE: [State["coverage"], string, string][] = [
  ["two", "Shared benchmarks", "Ones two or more of these models ran"],
  ["all", "Common to all", "Ones every one of these models ran"],
  ["any", "Everything", "Every benchmark any of them ran"],
];

// Everything that changes what the table shows, in a sheet: at the side on a wide screen, from the bottom on a phone.
export function Settings({ state, update, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  const { machine, budget } = state;
  const specs = specsOf(machine);
  const setMachine = (kind: Machine["kind"]) => {
    const ram = machine.kind === "any" ? 32 : machine.ram;
    update({ machine: kind === "any" ? { kind } : kind === "card" ? { kind, ram, vram: machine.kind === "card" ? machine.vram : 12 } : { kind, ram } });
  };

  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-labelledby="settings-title">
      <div className="sheet-inner">
        <span className="grab" aria-hidden="true" />
        <header className="sheet-head">
          <h2 id="settings-title">Settings</h2>
          <button type="button" className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
        </header>

        <div className="sheet-body">
          <fieldset>
            <legend>Your setup</legend>
            <p className="hint">Used for the "On your setup" row and the model list's "runs on my setup" option.</p>
            <div className="fields">
              <label className="field">Machine
                <select value={machine.kind} onChange={(e) => setMachine(e.target.value as Machine["kind"])}>
                  <option value="any">Any machine</option>
                  <option value="apple">Mac (Apple Silicon)</option>
                  <option value="card">PC with a graphics card</option>
                  <option value="cpu">PC without a graphics card</option>
                </select>
              </label>
              {machine.kind !== "any" && (
                <label className="field">{machine.kind === "apple" ? "Unified memory" : "System RAM"}
                  <select value={machine.ram} onChange={(e) => update({ machine: { ...machine, ram: Number(e.target.value) } })}>
                    {RAM_SIZES.map((gb) => <option key={gb} value={gb}>{gb} GB</option>)}
                  </select>
                </label>
              )}
              {machine.kind === "card" && (
                <label className="field">Graphics card memory
                  <select value={machine.vram} onChange={(e) => update({ machine: { ...machine, vram: Number(e.target.value) } })}>
                    {VRAM_SIZES.map((gb) => <option key={gb} value={gb}>{gb} GB</option>)}
                  </select>
                </label>
              )}
              <label className="field">Budget
                <select value={String(budget)} onChange={(e) => {
                  const v = e.target.value;
                  update({ budget: v === "any" || v === "local" ? v : Number(v) });
                }}>
                  {BUDGETS.map(([b, label]) => <option key={String(b)} value={String(b)}>{label}</option>)}
                </select>
              </label>
            </div>
            {specs && <p className="hint">{describeSpecs(specs)}</p>}
          </fieldset>

          <fieldset>
            <legend>Benchmarks to list</legend>
            <div className="options">
              {COVERAGE.map(([value, label, detail]) => (
                <label key={value} className="option">
                  <span><strong>{label}</strong><span className="sub">{detail}</span></span>
                  <input type="radio" name="coverage" checked={state.coverage === value} onChange={() => update({ coverage: value })} />
                </label>
              ))}
              <label className="option">
                <span><strong>Independent results only</strong><span className="sub">Hide numbers reported by a model's maker or submitted by the community</span></span>
                <input type="checkbox" checked={state.independentOnly} onChange={(e) => update({ independentOnly: e.target.checked })} />
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>Reading the table</legend>
            <ul className="legend">
              <li><span className="swatch" />Green: best in the row.</li>
              <li>Bars show scores on a 0 to 100 scale, where 50 is an average model.</li>
              <li>Open an area to see the benchmarks behind its score.</li>
              <li><i>Italic</i>: tested by someone other than the rest of the row, so not ranked.</li>
              <li>°: reported by the model's maker or submitted by the community.</li>
              <li>Select a number to open the source it was published in.</li>
            </ul>
          </fieldset>
        </div>

        <footer className="sheet-foot">
          <button type="button" className="primary" onClick={() => dialog.current?.close()}>Done</button>
        </footer>
      </div>
    </dialog>
  );
}
