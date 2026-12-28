import { createServer, type ViteDevServer } from "vite";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    baseUrl: string;
  }
}

let server: ViteDevServer | undefined;

/** Starts the Vite dev server on 5181 (5180 stays free for `npm run dev`) and shares its URL with the tests. */
export async function setup(project: TestProject) {
  server = await createServer({ root: process.cwd(), logLevel: "error", server: { port: Number(process.env.VISUAL_PORT ?? 5181), strictPort: true, host: "127.0.0.1" } });
  await server.listen();
  project.provide("baseUrl", `http://127.0.0.1:${server.config.server.port}`);
}

export async function teardown() {
  await server?.close();
}
