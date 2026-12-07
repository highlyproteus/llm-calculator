// The Hugging Face Hub: searching every published model (any publisher: unsloth, bartowski, lmstudio-community…),
// finding the model a repo was made from, and the benchmark results a repo publishes in its .eval_results/ files.
// The Hub API sends CORS headers, so the browser calls it directly.
import type { BenchInfo, ResultRow } from "./types.ts";

const HUB = "https://huggingface.co";

export type HubEval = {
  verified?: boolean;
  data: {
    dataset: { id: string; task_id?: string };
    value: number;
    date?: string;
    notes?: string;
    source?: { url?: string; name?: string; user?: string };
  };
};

export type HubModel = {
  id: string;
  author?: string;
  downloads?: number;
  likes?: number;
  pipeline_tag?: string;
  tags?: string[];
  cardData?: { base_model?: string | string[] };
  evalResults?: HubEval[] | null;
};

// Repos a repo was made from: quantized, fine-tuned, merged or adapted. Card metadata first, then the Hub's tags
// ("base_model:quantized:Qwen/Qwen3.8-27B").
export function baseModels(m: HubModel): string[] {
  const card = m.cardData?.base_model;
  const fromCard = Array.isArray(card) ? card : card ? [card] : [];
  const fromTags = (m.tags ?? []).flatMap((t) => (t.startsWith("base_model:") ? [t.split(":").at(-1)!] : []));
  return [...new Set([...fromCard, ...fromTags])];
}

// The benchmarked model a repo stands for: the repo itself when it's a known model or download, else what it
// was made from.
export function modelFor(repo: string, bases: string[], map: Record<string, string>): string | undefined {
  for (const r of [repo, ...bases]) {
    const id = map[r.toLowerCase()];
    if (id) return id;
  }
  return undefined;
}

// A repo's published eval results as rows the comparison understands. Values are kept exactly as published:
// submitters don't agree on scales (0.61 or 61), so these rows only rank results from the same source.
export function evalRows(repo: string, evals: HubEval[]): { rows: ResultRow[]; benches: BenchInfo[] } {
  const benches = new Map<string, BenchInfo>();
  const rows: ResultRow[] = [];
  for (const e of evals) {
    const { dataset, value, date, notes, source } = e.data ?? {};
    if (!dataset?.id || typeof value !== "number") continue;
    const id = `hf:${dataset.id}${dataset.task_id ? `#${dataset.task_id}` : ""}`;
    if (!benches.has(id)) {
      const name = dataset.id.split("/").at(-1)!;
      const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const task = dataset.task_id && plain(dataset.task_id) !== plain(name) ? ` (${dataset.task_id})` : "";
      benches.set(id, {
        id, name: `${name}${task}`, kind: "linear", url: `${HUB}/datasets/${dataset.id}`, published: true,
        description: `Published on Hugging Face against the ${dataset.id} benchmark. Shown as published; submitters can use different scales.`,
      });
    }
    const own = !source?.url || source.url.startsWith(`${HUB}/${repo}`);
    rows.push({
      b: id,
      s: value,
      by: e.verified ? "independent" : own ? "lab" : "submitted",
      ev: source?.name ?? (source?.user ? `${source.user} on Hugging Face` : `${repo} model card`),
      url: source?.url ?? `${HUB}/${repo}`,
      d: date?.slice(0, 10),
      note: [notes, `Listed in ${repo}'s eval results on Hugging Face${e.verified ? " (verified)" : ""}.`].filter(Boolean).join(" "),
    });
  }
  return { rows, benches: [...benches.values()] };
}

export async function searchHub(query: string, signal: AbortSignal): Promise<HubModel[]> {
  const q = new URLSearchParams({ search: query, sort: "downloads", limit: "25" });
  for (const f of ["downloads", "likes", "pipeline_tag", "tags"]) q.append("expand[]", f);
  const r = await fetch(`${HUB}/api/models?${q}`, { signal });
  if (!r.ok) throw new Error(`Hugging Face search: HTTP ${r.status}`);
  return r.json();
}

// One repo with what the comparison needs; null when it doesn't exist or the Hub can't be reached.
export async function fetchHubModel(repo: string): Promise<HubModel | null> {
  const q = new URLSearchParams();
  for (const f of ["author", "downloads", "likes", "pipeline_tag", "tags", "cardData", "evalResults"]) q.append("expand[]", f);
  try {
    const r = await fetch(`${HUB}/api/models/${repo}?${q}`);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

// A publisher's avatar on the Hub (an organisation, else a user); null when it has none. Asked once per publisher.
const avatars = new Map<string, Promise<string | null>>();
export function hubAvatar(author: string): Promise<string | null> {
  let found = avatars.get(author);
  if (!found) {
    found = (async () => {
      for (const kind of ["organizations", "users"]) {
        const r = await fetch(`${HUB}/api/${kind}/${author}/avatar`);
        if (!r.ok) continue;
        const body: { avatarUrl?: string } = await r.json();
        return body.avatarUrl ?? null;
      }
      return null;
    })().catch(() => null);
    avatars.set(author, found);
  }
  return found;
}
