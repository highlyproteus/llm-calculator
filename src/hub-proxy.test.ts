// api/hub.ts must only ever reach the Hub's API and avatar CDN, and only serve raster images.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { GET } from "../api/hub.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// Answers each request from `routes` by URL prefix, and records what was asked and how.
function fakeHub(routes: Record<string, () => Response>) {
  const asked: { url: string; redirect?: RequestRedirect }[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    asked.push({ url, redirect: init?.redirect });
    const match = Object.keys(routes).find((p) => url.startsWith(p));
    return match ? routes[match]() : new Response(null, { status: 404 });
  };
  return asked;
}

const call = (query: string) => GET(new Request(`https://site.test/api/hub?${query}`));
const avatarJson = (avatarUrl: string) => () => Response.json({ avatarUrl });
const image = (type: string) => () => new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": type } });

test("names that would walk to other Hub paths are refused without a request", async () => {
  const asked = fakeHub({});
  for (const q of ["op=model&repo=../..", "op=model&repo=a/..", "op=model&repo=.x/y", "op=avatar&author=..", "op=avatar&author=a/b"]) {
    assert.equal((await call(q)).status, 400, q);
  }
  assert.deepEqual(asked, []);
});

test("Hub requests never follow redirects", async () => {
  const asked = fakeHub({ "https://huggingface.co/api/models/unsloth/x": () => Response.json({ id: "unsloth/x" }) });
  assert.equal((await call("op=model&repo=unsloth/x")).status, 200);
  assert.deepEqual(asked.map((a) => a.redirect), ["error"]);
});

test("an avatar is served only from the Hub's CDN over HTTPS, as a raster image", async () => {
  const cdn = "https://cdn-avatars.huggingface.co/v1/a.png";
  fakeHub({ "https://huggingface.co/api/organizations/ok/avatar": avatarJson(cdn), [cdn]: image("image/png") });
  const ok = await call("op=avatar&author=ok");
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("Content-Type"), "image/png");

  for (const [author, url, type] of [
    ["svg", cdn, "image/svg+xml"],
    ["elsewhere", "https://evil.test/a.png", "image/png"],
    ["lookalike", "https://cdn-avatars.huggingface.co.evil.test/a.png", "image/png"],
    ["plain", "http://cdn-avatars.huggingface.co/a.png", "image/png"],
  ]) {
    const asked = fakeHub({ [`https://huggingface.co/api/organizations/${author}/avatar`]: avatarJson(url), [url]: image(type) });
    assert.equal((await call(`op=avatar&author=${author}`)).status, 404, author);
    if (author !== "svg") assert.ok(!asked.some((a) => a.url === url), `${author}: fetched ${url}`);
  }
});
