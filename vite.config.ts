import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// In development, serve api/*.ts the way Vercel does in production: each file's GET(Request) answers /api/<file>.
const api = (): Plugin => ({
  name: "vercel-api",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const name = req.url?.match(/^\/api\/([\w-]+)(?:\?|$)/)?.[1];
      if (!name || req.method !== "GET") return next();
      try {
        const mod = await server.ssrLoadModule(`/api/${name}.ts`);
        const response: Response = await mod.GET(new Request(new URL(req.url!, "http://localhost")));
        res.statusCode = response.status;
        response.headers.forEach((value, key) => res.setHeader(key, value));
        if (response.body) Readable.fromWeb(response.body as ReadableStream).pipe(res);
        else res.end();
      } catch (e) {
        next(e);
      }
    });
  },
});

export default defineConfig({
  plugins: [react(), api()],
});
