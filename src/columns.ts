// A column of the comparison is a benchmarked model, a Hugging Face repo (an unsloth GGUF, a fine-tune…)
// that stands in for the model it was made from, plus whatever results the repo itself publishes, or a model
// listed on OpenRouter that nobody has benchmarked yet.
import { baseModels, modelFor, type HubModel } from "./hf.ts";
import { listedModel, OR, type Listing } from "./openrouter.ts";
import type { IndexData, ModelInfo } from "./types.ts";

export const HF = "hf:";

export type Column = {
  key: string; // as in the URL: a model id, "hf:<org>/<repo>", or "or:<author>/<slug>"
  name: string;
  provider: string;
  model?: ModelInfo; // whose scores, results, price and downloads the column shows
  repo?: string; // the Hugging Face repo whose published eval results the column shows
  madeFrom?: boolean; // the repo is a download or derivative of `model`, not the model's own repo
  icon?: string; // the maker's logo for a benchmarked model (ModelInfo.icon)
  author?: string; // the Hugging Face publisher of a repo column, whose avatar stands in for a logo
  listing?: Listing; // an OpenRouter model whatmodel doesn't have: price and context only, no benchmarks
};

export function columnFor(
  key: string, data: IndexData, byId: ReadonlyMap<string, ModelInfo>, hub: ReadonlyMap<string, HubModel | null>,
  listed: ReadonlyMap<string, Listing> | null,
): Column {
  if (key.startsWith(OR)) {
    const id = key.slice(OR.length);
    const listing = listed?.get(id);
    // Once whatmodel benchmarks it, the same link shows the benchmarks.
    const model = listing && byId.get(listedModel(listing, data.hf, byId) ?? "");
    if (model) return { key, name: model.name, provider: model.provider, model, repo: model.repo, icon: model.icon };
    const [author, slug] = id.split("/");
    return { key, name: listing?.name ?? slug, provider: listing?.provider ?? author, author: listing?.author, listing };
  }
  if (!key.startsWith(HF)) {
    const model = byId.get(key)!;
    return { key, name: model.name, provider: model.provider, model, repo: model.repo, icon: model.icon };
  }
  const repo = key.slice(HF.length);
  const info = hub.get(repo);
  const id = modelFor(repo, info ? baseModels(info) : [], data.hf);
  const model = id ? byId.get(id) : undefined;
  const [author, name] = repo.split("/");
  return { key, name, provider: author, author, model, repo, madeFrom: !!model && model.repo?.toLowerCase() !== repo.toLowerCase() };
}

// The key to use for a Hub repo: the model itself when the repo is that model's own repo.
export function keyForRepo(repo: string, data: IndexData, byId: ReadonlyMap<string, ModelInfo>) {
  const id = data.hf[repo.toLowerCase()];
  return id && byId.get(id)?.repo?.toLowerCase() === repo.toLowerCase() ? id : `${HF}${repo}`;
}

// Repos whose published eval results a column shows: its own, and its base model's when it was made from one.
export const columnRepos = (c: Column) => [...new Set([c.repo, c.madeFrom ? c.model?.repo : undefined].filter((r): r is string => !!r))];
