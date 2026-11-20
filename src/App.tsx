import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_MODELS } from "./compare.ts";
import { placements } from "./calculator.ts";
import { parseState, stateQuery, type State } from "./url.ts";
import type { IndexData, ResultRow } from "./types.ts";
import { PickerDialog, type PickerRequest } from "./components/PickerDialog.tsx";
import { SetupBar } from "./components/SetupBar.tsx";
import { CompareTable } from "./components/CompareTable.tsx";

export function App() {
  const [data, setData] = useState<IndexData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch("/data/index.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`index.json: HTTP ${r.status}`))))
      .then(setData, (e: unknown) => setError(String(e)));
  }, []);
  if (error) return <p className="status error">Couldn't load the model data ({error}).</p>;
  if (!data) return <p className="status">Loading models…</p>;
  return <Workspace data={data} />;
}

function Workspace({ data }: { data: IndexData }) {
  const byId = useMemo(() => new Map(data.models.map((m) => [m.id, m])), [data]);
  const [state, setState] = useState<State>(() => parseState(location.search, new Set(byId.keys())));
  const update = (patch: Partial<State>) => setState((s) => ({ ...s, ...patch }));

  useEffect(() => {
    history.replaceState(null, "", `?${stateQuery(state)}`);
  }, [state]);

  // Each model's results are fetched once, when it's first compared.
  const [results, setResults] = useState<ReadonlyMap<string, ResultRow[]>>(new Map());
  const requested = useRef(new Set<string>());
  useEffect(() => {
    for (const id of state.models) {
      if (requested.current.has(id)) continue;
      requested.current.add(id);
      const empty = !byId.get(id)?.results;
      (empty ? Promise.resolve([]) : fetch(`/data/results/${id}.json`).then((r) => (r.ok ? r.json() : [])))
        .catch(() => [])
        .then((rows: ResultRow[]) => setResults((prev) => new Map(prev).set(id, rows)));
    }
  }, [state.models, byId]);

  const selected = useMemo(() => state.models.map((id) => byId.get(id)!), [state.models, byId]);
  const main = selected[0] ?? null;
  const placed = useMemo(() => placements(selected, "overall", state.machine, state.budget), [selected, state.machine, state.budget]);
  // How every model scores and runs on the current setup, for the model list.
  const catalog = useMemo(() => placements(data.models, state.area, state.machine, state.budget), [data.models, state.area, state.machine, state.budget]);
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  const full = state.models.length >= MAX_MODELS;

  const add = (id: string) => {
    if (state.models.includes(id) || full) return;
    update({ models: [...state.models, id] });
  };
  const remove = (id: string) => update({ models: state.models.filter((m) => m !== id) });
  const makeMain = (id: string) => update({ models: [id, ...state.models.filter((m) => m !== id)] });
  // Choosing a different main model replaces the current one.
  const replaceMain = (id: string) => update({ models: [id, ...state.models.slice(1).filter((m) => m !== id)] });

  return (
    <>
      <header className="site">
        <h1>LLM Calculator</h1>
        <p>
          Choose a main model, add up to {MAX_MODELS - 1} others, and see where each one wins on every published benchmark.
          Set your machine and budget to find models close to your main one that you can actually run.
        </p>
      </header>
      <main>
        <SetupBar
          data={data} state={state} update={update} main={main} full={full} onAdd={add}
          onSeeAll={() => setPicker({ mode: "add", close: true, fits: state.machine.kind !== "any" || state.budget !== "any" })}
        />
        <CompareTable
          data={data} selected={selected} results={results} placed={placed} state={state} update={update}
          onAdd={() => setPicker({ mode: "add" })} onChangeMain={() => setPicker({ mode: "main" })}
          onMakeMain={makeMain} onRemove={remove}
        />
      </main>
      {picker && (
        <PickerDialog
          request={picker} data={data} catalog={catalog} state={state} update={update} main={main} selected={state.models}
          onPick={(id) => {
            if (picker.mode === "main") {
              if (state.models.includes(id)) makeMain(id);
              else replaceMain(id);
              setPicker(null);
            } else add(id);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      <footer className="site">
        <p>
          Benchmark results, scores, prices and memory figures come from <a href="https://whatmodel.sh">whatmodel.sh</a> (
          <a href={`${data.upstream.repo}/tree/${data.upstream.commit}`}>data at {data.upstream.commit.slice(0, 7)}</a>, updated {data.updated.slice(0, 10)}),
          used under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Each result links to the source it was published in,
          which keeps its own licence. Scores are whatmodel's combined scale (50 = average model, 15 = one standard deviation),{" "}
          <a href="https://whatmodel.sh/method">explained here</a>. Figures are estimates and can be incomplete or wrong.
        </p>
        <p>
          Missing a model or a result? <a href={`${data.upstream.repo}/blob/main/CONTRIBUTING.md`}>Add it to whatmodel</a> and it shows up here on the next data refresh.{" "}
          <a href="/data/DATA-LICENSE.md">Licence details</a> · <a href="/data/LICENSE-whatmodel.txt">whatmodel code licence (MIT)</a>.
        </p>
      </footer>
    </>
  );
}
