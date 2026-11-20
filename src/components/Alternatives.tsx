import { useMemo, useState } from "react";
import { describeSpecs, price, whereLabel } from "../../vendor/whatmodel/lib/format.ts";
import type { Sort } from "../../vendor/whatmodel/lib/fit.ts";
import { alternatives, RAM_SIZES, scoreIn, specsOf, VRAM_SIZES, type Budget, type Machine } from "../calculator.ts";
import type { State } from "../url.ts";
import type { IndexData, ModelInfo } from "../types.ts";

type Props = {
  data: IndexData;
  main: ModelInfo | null;
  state: State;
  update: (patch: Partial<State>) => void;
  selected: string[];
  onAdd: (id: string) => void;
  full: boolean;
};

const BUDGETS: [Budget, string][] = [
  ["any", "Any price, or run it locally"],
  ["local", "Run locally only (free)"],
  ...[0.25, 0.5, 1, 2, 5, 10].map((p): [Budget, string] => [p, `API up to $${p} / 1M tokens, or locally`]),
];
const SORTS: [Sort, string][] = [["score", "Best score"], ["ram", "Least memory"], ["where", "Cheapest"]];
const PAGE = 15;

export function Alternatives({ data, main, state, update, selected, onAdd, full }: Props) {
  const [sort, setSort] = useState<Sort>("score");
  const [thin, setThin] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const { machine, budget, area, within } = state;
  const areaLabel = area === "overall" ? "overall" : data.areas.find((a) => a.id === area)?.title ?? area;
  const reference = main ? scoreIn(main, area) : undefined;

  const rows = useMemo(() => {
    const all = alternatives(data.models, area, machine, budget, { thin, sort });
    return reference ? all.filter((r) => r.score !== null && r.score >= reference.g - within) : all;
  }, [data.models, area, machine, budget, thin, sort, reference, within]);

  const specs = specsOf(machine);
  const setMachine = (kind: Machine["kind"]) => {
    const ram = machine.kind === "any" ? 32 : machine.ram;
    update({ machine: kind === "any" ? { kind } : kind === "card" ? { kind, ram, vram: machine.kind === "card" ? machine.vram : 12 } : { kind, ram } });
    setShown(PAGE);
  };

  return (
    <section className="panel calculator" aria-labelledby="calc-title">
      <h2 id="calc-title">{main ? <>Find models close to <em>{main.name}</em></> : "Find models"}</h2>
      <div className="controls">
        <label>
          Your machine
          <select value={machine.kind} onChange={(e) => setMachine(e.target.value as Machine["kind"])}>
            <option value="any">Any machine (don't check)</option>
            <option value="apple">Mac with Apple Silicon</option>
            <option value="card">PC with a graphics card</option>
            <option value="cpu">PC without a graphics card</option>
          </select>
        </label>
        {machine.kind !== "any" && (
          <label>
            {machine.kind === "apple" ? "Unified memory" : "System RAM"}
            <select value={machine.ram} onChange={(e) => update({ machine: { ...machine, ram: Number(e.target.value) } })}>
              {RAM_SIZES.map((gb) => <option key={gb} value={gb}>{gb} GB</option>)}
            </select>
          </label>
        )}
        {machine.kind === "card" && (
          <label>
            Graphics card memory
            <select value={machine.vram} onChange={(e) => update({ machine: { ...machine, vram: Number(e.target.value) } })}>
              {VRAM_SIZES.map((gb) => <option key={gb} value={gb}>{gb} GB</option>)}
            </select>
          </label>
        )}
        <label>
          Budget
          <select value={String(budget)} onChange={(e) => {
            const v = e.target.value;
            update({ budget: v === "any" || v === "local" ? v : Number(v) });
          }}>
            {BUDGETS.map(([b, label]) => <option key={String(b)} value={String(b)}>{label}</option>)}
          </select>
        </label>
        <label>
          Compare on
          <select value={area} onChange={(e) => update({ area: e.target.value })}>
            <option value="overall">Overall score</option>
            {data.areas.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
        </label>
        {reference && (
          <label>
            At most this many points below
            <input type="number" min={0} max={50} step={1} value={within} onChange={(e) => update({ within: Math.max(0, Number(e.target.value) || 0) })} />
          </label>
        )}
        <label>
          Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map(([s, label]) => <option key={s} value={s}>{label}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={thin} onChange={(e) => setThin(e.target.checked)} />
          Include models with fewer than 3 results
        </label>
      </div>
      <p className="hint">
        {specs && <>{describeSpecs(specs)}. </>}
        {main && reference
          ? <>{main.name} scores <strong>{reference.g.toFixed(1)}</strong> ± {reference.pm} {areaLabel === "overall" ? "overall" : `on ${areaLabel.toLowerCase()}`}; showing models that score at least {(reference.g - within).toFixed(1)}. </>
          : main ? <>{main.name} has no {areaLabel === "overall" ? "overall" : areaLabel.toLowerCase()} score yet, so every model is shown. </> : null}
        Scores are whatmodel's combined score (50 = average model). Memory is what the download needs with an 8k-token conversation;
        scores describe the published model, and a quantized download may do somewhat worse.
      </p>
      {rows.length === 0 ? (
        <p className="empty">Nothing matches. Try more memory, a higher budget, or more points below.</p>
      ) : (
        <div className="table-wrap">
          <table className="alts">
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col" className="num">Score</th>
                {reference && <th scope="col" className="num">vs main</th>}
                <th scope="col">How it runs</th>
                <th scope="col" className="num">Memory</th>
                <th scope="col" className="num">API price</th>
                <th scope="col"><span className="visually-hidden">Add</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, shown).map((r) => {
                const added = selected.includes(r.id);
                const delta = reference && r.score !== null ? r.score - reference.g : null;
                return (
                  <tr key={r.id} className={r.id === main?.id ? "is-main" : undefined}>
                    <th scope="row">
                      {r.name}{r.quant && <span className="quant"> · {r.quant}</span>}
                      <span className="provider">{r.provider}{r.open_weights ? " · open weights" : ""}{r.thin ? " · few results" : ""}</span>
                    </th>
                    <td className="num">{r.score?.toFixed(1)}<span className="pm"> ±{r.pm}</span></td>
                    {reference && (
                      <td className="num">
                        {delta !== null && <span className={`delta ${delta >= 0 ? "up" : "down"}`}>{`${delta >= 0 ? "+" : "−"}${Math.abs(delta).toFixed(1)}`}</span>}
                      </td>
                    )}
                    <td>{whereLabel(r)}</td>
                    <td className="num">{r.mem_gb === null ? "–" : `${r.mem_gb} GB`}</td>
                    <td className="num">{r.price === null ? "–" : price(r.price)}</td>
                    <td>
                      <button type="button" className="add" disabled={added || full} onClick={() => onAdd(r.id)}>
                        {added ? "Added" : "+ Compare"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length > shown && (
            <button type="button" className="more" onClick={() => setShown((n) => n + PAGE)}>
              Show {Math.min(PAGE, rows.length - shown)} more of {rows.length - shown}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
