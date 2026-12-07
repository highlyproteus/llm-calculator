import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_MODELS } from "./compare.ts";
import { hasSetup, placements } from "./calculator.ts";
import { columnFor, columnRepos, HF } from "./columns.ts";
import { evalRows, fetchHubModel, type HubModel } from "./hf.ts";
import { fetchListings, OR, type Listing } from "./openrouter.ts";
import { parseState, stateQuery, type State } from "./url.ts";
import type { BenchInfo, IndexData, ModelInfo, ResultRow } from "./types.ts";
import { PickerDialog, type PickerRequest } from "./components/PickerDialog.tsx";
import { CompareTable } from "./components/CompareTable.tsx";
import { ThemeMenu } from "./components/ThemeMenu.tsx";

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

  // Hugging Face repos the columns need (to find a repo's base model, and the results repos publish), fetched once each.
  const [hub, setHub] = useState<ReadonlyMap<string, HubModel | null>>(new Map());
  const askedHub = useRef(new Set<string>());
  const [picker, setPicker] = useState<PickerRequest | null>(null);

  // OpenRouter's model list, for models too new to be benchmarked: fetched the first time the model list opens,
  // or straight away when the link already names one. null until it arrives; empty when it can't be reached.
  const [listed, setListed] = useState<ReadonlyMap<string, Listing> | null>(null);
  const askedListed = useRef(false);
  const wantsListed = picker !== null || state.models.some((k) => k.startsWith(OR));
  useEffect(() => {
    if (!wantsListed || askedListed.current) return;
    askedListed.current = true;
    fetchListings().then((all) => setListed(new Map(all.map((l) => [l.id, l]))), () => setListed(new Map()));
  }, [wantsListed]);

  const columns = useMemo(() => state.models.map((key) => columnFor(key, data, byId, hub, listed)), [state.models, data, byId, hub, listed]);
  useEffect(() => {
    const repos = columns.flatMap((c) => [...(c.key.startsWith(HF) ? [c.key.slice(HF.length)] : []), ...columnRepos(c)]);
    for (const repo of repos) {
      if (askedHub.current.has(repo)) continue;
      askedHub.current.add(repo);
      fetchHubModel(repo).then((info) => setHub((prev) => new Map(prev).set(repo, info)));
    }
  }, [columns]);

  // Each model's benchmark results are fetched once, when it's first compared.
  const [results, setResults] = useState<ReadonlyMap<string, ResultRow[]>>(new Map());
  const requested = useRef(new Set<string>());
  useEffect(() => {
    for (const m of columns.flatMap((c) => (c.model ? [c.model] : []))) {
      if (requested.current.has(m.id)) continue;
      requested.current.add(m.id);
      (m.results ? fetch(`/data/results/${m.id}.json`).then((r) => (r.ok ? r.json() : [])) : Promise.resolve([]))
        .catch(() => [])
        .then((rows: ResultRow[]) => setResults((prev) => new Map(prev).set(m.id, rows)));
    }
  }, [columns]);

  const published = useMemo(() => new Map([...hub].map(([repo, info]) => [repo, evalRows(repo, info?.evalResults ?? [])])), [hub]);
  const perColumn = useMemo(() => columns.map((c) => [
    ...(c.model ? results.get(c.model.id) ?? [] : []),
    ...columnRepos(c).flatMap((repo) => published.get(repo)?.rows ?? []),
  ]), [columns, results, published]);
  const hubBenches = useMemo(() => [...new Map([...published.values()].flatMap((p) => p.benches.map((b): [string, BenchInfo] => [b.id, b]))).values()], [published]);
  const loading = columns.filter((c) => (c.model && !results.has(c.model.id)) || (c.key.startsWith(OR) && listed === null)
    || (c.key.startsWith(HF) && !hub.has(c.key.slice(HF.length))) || columnRepos(c).some((r) => !hub.has(r))).map((c) => c.name);

  const models = useMemo(() => [...new Map(columns.flatMap((c): [string, ModelInfo][] => (c.model ? [[c.model.id, c.model]] : []))).values()], [columns]);
  const placed = useMemo(() => placements(models, state.machine, state.budget), [models, state.machine, state.budget]);
  // How every model runs on the current setup, for the model list.
  const catalog = useMemo(() => placements(data.models, state.machine, state.budget), [data.models, state.machine, state.budget]);

  const add = (key: string) => {
    if (state.models.includes(key) || state.models.length >= MAX_MODELS) return;
    update({ models: [...state.models, key] });
  };
  const remove = (key: string) => update({ models: state.models.filter((k) => k !== key) });
  const makeMain = (key: string) => update({ models: [key, ...state.models.filter((k) => k !== key)] });
  const replace = (index: number, key: string) => {
    const next = state.models.map((k, i) => (i === index ? key : k));
    update({ models: next.filter((k, i) => next.indexOf(k) === i) });
  };

  const [copied, setCopied] = useState(false);
  const share = () => navigator.clipboard.writeText(location.href).then(
    () => { setCopied(true); setTimeout(() => setCopied(false), 2000); },
    () => { window.prompt("Copy this link to share the comparison", location.href); },
  );

  return (
    <>
      <header className="appbar">
        <div className="appbar-in">
          <a className="brand" href="/"><span className="logo" aria-hidden="true">=</span>LLM Calculator</a>
          <span className="appbar-meta">Data updated {data.updated.slice(0, 10)}</span>
          <ThemeMenu />
          <button type="button" className="ghost" onClick={share} title="Copy a link to this exact comparison">
            {copied ? "✓ Link copied" : "Share"}
          </button>
        </div>
      </header>
      <section className="intro">
        <h1>Compare language models, benchmark by benchmark</h1>
        <p>
          Pick a main model and up to {MAX_MODELS - 1} others, then see where each one wins. Search any model on Hugging Face
          by name or publisher: unsloth, bartowski, lmstudio-community and the rest.
        </p>
      </section>
      <main>
        <CompareTable
          data={data} columns={columns} perColumn={perColumn} hubBenches={hubBenches} loading={loading} placed={placed}
          state={state} update={update}
          onAdd={() => setPicker({ mode: "add" })} onChange={(index) => setPicker({ mode: "replace", index })}
          onMakeMain={makeMain} onRemove={remove}
        />
      </main>
      {picker && (
        <PickerDialog
          request={picker} data={data} byId={byId} catalog={catalog} setup={hasSetup(state.machine, state.budget)}
          columns={columns} listed={listed}
          onPick={(key) => {
            if (picker.mode === "replace") {
              replace(picker.index, key);
              setPicker(null);
            } else add(key);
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
          Rows under "Published on Hugging Face" come live from each repo's eval results on the Hugging Face Hub, shown as published.
          Missing a model or a result? <a href={`${data.upstream.repo}/blob/main/CONTRIBUTING.md`}>Add it to whatmodel</a> and it shows up here on the next data refresh.
          Until then, models too new to be benchmarked are listed with their price from <a href="https://openrouter.ai/models">OpenRouter</a>'s live model list.{" "}
          <a href="/data/DATA-LICENSE.md">Licence details</a> · <a href="/data/LICENSE-whatmodel.txt">whatmodel code licence (MIT)</a>.
          Logos are trademarks of their owners, shown only to identify each model's maker or publisher.
          No cookies, accounts or tracking: <a href="/privacy">privacy</a>.
        </p>
      </footer>
    </>
  );
}
