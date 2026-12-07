// The Hugging Face Hub, asked by this server instead of the visitor's browser, so visitors' IP addresses and
// browser details never reach huggingface.co. Only the three requests the app makes are allowed, with checked
// inputs, so this can't be used to fetch anything else. Responses are cached by Vercel's CDN (s-maxage), which
// also keeps the number of requests to the Hub down.
//   /api/hub?op=search&q=<text>     models matching a search, most downloaded first
//   /api/hub?op=model&repo=<a>/<b>  one repo with its card data and eval results
//   /api/hub?op=avatar&author=<a>   a publisher's avatar image (organisation, else user)

const HUB = "https://huggingface.co";
const NAME = /^[\w.-]{1,96}$/;
const REPO = /^[\w.-]{1,96}\/[\w.-]{1,96}$/;

const cached = (body: BodyInit | null, status: number, seconds: number, type = "application/json") =>
  new Response(body, {
    status,
    headers: { "Content-Type": type, "Cache-Control": `public, max-age=${Math.min(seconds, 300)}, s-maxage=${seconds}, stale-while-revalidate=86400` },
  });

const expand = (fields: string[]) => fields.map((f) => `expand[]=${f}`).join("&");

export async function GET(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams;
  const op = q.get("op");

  if (op === "search") {
    const text = q.get("q")?.trim() ?? "";
    if (text.length < 2 || text.length > 100) return cached(JSON.stringify({ error: "bad query" }), 400, 60);
    const r = await fetch(`${HUB}/api/models?${new URLSearchParams({ search: text, sort: "downloads", limit: "25" })}&${expand(["downloads", "likes", "pipeline_tag", "tags"])}`);
    return cached(await r.text(), r.ok ? 200 : 502, r.ok ? 600 : 30);
  }

  if (op === "model") {
    const repo = q.get("repo") ?? "";
    if (!REPO.test(repo)) return cached(JSON.stringify({ error: "bad repo" }), 400, 60);
    const r = await fetch(`${HUB}/api/models/${repo}?${expand(["author", "downloads", "likes", "pipeline_tag", "tags", "cardData", "evalResults"])}`);
    return cached(r.ok ? await r.text() : JSON.stringify({ error: `hub ${r.status}` }), r.ok ? 200 : r.status === 404 ? 404 : 502, r.ok ? 3600 : 300);
  }

  if (op === "avatar") {
    const author = q.get("author") ?? "";
    if (!NAME.test(author)) return cached(null, 400, 60);
    for (const kind of ["organizations", "users"]) {
      const r = await fetch(`${HUB}/api/${kind}/${author}/avatar`);
      if (!r.ok) continue;
      const body: { avatarUrl?: string } = await r.json();
      // Only images from the Hub's own avatar hosts.
      const url = body.avatarUrl && new URL(body.avatarUrl, HUB);
      if (!url || !/(^|\.)huggingface\.co$/.test(url.hostname)) break;
      const img = await fetch(url);
      const type = img.headers.get("Content-Type") ?? "";
      if (!img.ok || !type.startsWith("image/")) break;
      return cached(await img.arrayBuffer(), 200, 86400 * 7, type);
    }
    return cached(null, 404, 86400);
  }

  return cached(JSON.stringify({ error: "unknown op" }), 400, 60);
}
