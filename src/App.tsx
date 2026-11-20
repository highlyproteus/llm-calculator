import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_MODELS } from "./compare.ts";
import { placements } from "./calculator.ts";
import { parseState, stateQuery, type State } from "./url.ts";
import type { IndexData, ResultRow } from "./types.ts";
import { ModelPicker } from "./components/ModelPicker.tsx";
import { Alternatives } from "./components/Alternatives.tsx";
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
  const main = state.main ? byId.get(state.main) ?? null : null;
  const placed = useMemo(() => placements(selected, state.machine, state.budget), [selected, state.machine, state.budget]);

  const add = (id: string) => {
    if (state.models.includes(id) || state.models.length >= MAX_MODELS) return;
    update({ models: [...state.models, id], main: state.main ?? id });
  };
  const remove = (id: string) => {
    const models = state.models.filter((m) => m !== id);
    update({ models, main: state.main === id ? (models[0] ?? null) : state.main });
  };

  return (
    <>
      <header className="site">
        <h1>LLM Calculator</h1>
        <p>
          Pick a main model and up to {MAX_MODELS - 1} others to see every published benchmark side by side and where each one wins.
          Then find models within reach of your main one that run on your machine or fit your budget.
        </p>
      </header>
      <main>
        <ModelPicker models={data.models} selected={selected} main={state.main} onAdd={add} onRemove={remove} onMain={(id) => update({ main: id })} />
        <Alternatives
          data={data} main={main} state={state} update={update}
          selected={state.models} onAdd={add} full={state.models.length >= MAX_MODELS}
        />
        <CompareTable data={data} selected={selected} main={state.main} results={results} placed={placed} state={state} update={update} />
      </main>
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
