// OpenRouter's public model list: the API models on sale today, with prices. whatmodel stays the only source of
// benchmarks; this list just lets a model be found and compared on price before anyone has benchmarked it.
// The endpoint needs no key; this site's /api/openrouter (api/openrouter.ts) fetches and trims it.

export const OR = "or:";

// What the endpoint returns, trimmed to the fields read here.
export type OpenRouterModel = {
  id: string; // "z-ai/glm-5.4", or "…:batch" for a variant of one
  name: string; // "Z.ai: GLM 5.4"
  created: number; // Unix seconds
  context_length?: number | null;
  hugging_face_id?: string | null;
  is_open_weight?: boolean;
  architecture?: { output_modalities?: string[] };
  pricing?: { prompt?: string; completion?: string };
};

export type Listing = {
  id: string; // OpenRouter's id, "<author>/<slug>"
  name: string;
  provider: string;
  author: string; // whose Hugging Face avatar stands in for a logo: the weights' publisher, else OpenRouter's author
  listed: string; // YYYY-MM-DD it appeared on OpenRouter
  open: boolean;
  repo?: string; // the weights on Hugging Face
  context_k?: number;
  price_in?: number; // USD per 1M tokens
  price_out?: number;
  price: number | null; // blended 3 input : 1 output, like whatmodel's
};

const perMillion = (perToken: string | undefined) => {
  const p = Number(perToken);
  return perToken !== undefined && p >= 0 ? Number((p * 1e6).toPrecision(6)) : undefined; // "-1" marks a price that varies
};

// Text models only, one per model: variants ("…:batch", "…:tee") and OpenRouter's own routers are left out.
export function listings(models: OpenRouterModel[]): Listing[] {
  return models.flatMap((m): Listing[] => {
    const [author, slug] = m.id.split("/");
    if (!slug || slug.includes(":") || author === "openrouter" || !m.architecture?.output_modalities?.includes("text")) return [];
    const [provider, ...rest] = m.name.split(": ");
    const price_in = perMillion(m.pricing?.prompt), price_out = perMillion(m.pricing?.completion);
    return [{
      id: m.id,
      name: rest.length ? rest.join(": ") : m.name,
      provider: rest.length ? provider : author,
      author: m.hugging_face_id?.split("/")[0] ?? author,
      listed: new Date(m.created * 1000).toISOString().slice(0, 10),
      open: !!m.is_open_weight,
      repo: m.hugging_face_id ?? undefined,
      context_k: m.context_length ? Math.round(m.context_length / 1000) : undefined,
      price_in, price_out,
      price: price_in !== undefined && price_out !== undefined ? (3 * price_in + price_out) / 4 : null,
    }];
  });
}

// The benchmarked model a listing is, if whatmodel has it: by its Hugging Face repo, else by name
// ("anthropic/claude-opus-4.5" is whatmodel's "claude-opus-4-5").
export function listedModel(l: Listing, hf: Record<string, string>, known: { has(id: string): boolean }): string | undefined {
  const byRepo = l.repo && hf[l.repo.toLowerCase()];
  if (byRepo) return byRepo;
  const id = l.id.split("/")[1].toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return known.has(id) ? id : undefined;
}

export async function fetchListings(): Promise<Listing[]> {
  const r = await fetch("/api/openrouter"); // api/openrouter.ts asks OpenRouter, so visitors never contact it
  if (!r.ok) throw new Error(`OpenRouter: HTTP ${r.status}`);
  const body: { data: OpenRouterModel[] } = await r.json();
  return listings(body.data);
}
