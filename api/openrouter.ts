// OpenRouter's public model list, fetched by this server instead of the visitor's browser (so visitors' IP
// addresses never reach openrouter.ai), trimmed to the fields the app reads (about a tenth of the size), and
// cached by Vercel's CDN for an hour.

type Model = Record<string, unknown> & { architecture?: { output_modalities?: unknown } };

const FIELDS = ["id", "name", "created", "context_length", "hugging_face_id", "is_open_weight", "pricing"];

export async function GET(): Promise<Response> {
  const r = await fetch("https://openrouter.ai/api/v1/models");
  if (!r.ok) return new Response(JSON.stringify({ error: `openrouter ${r.status}` }), { status: 502, headers: { "Cache-Control": "public, s-maxage=60" } });
  const body: { data: Model[] } = await r.json();
  const data = body.data.map((m) => ({
    ...Object.fromEntries(FIELDS.filter((f) => f in m).map((f) => [f, m[f]])),
    architecture: { output_modalities: m.architecture?.output_modalities },
  }));
  return new Response(JSON.stringify({ data }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
