import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

export async function resolve(specifier, context, next) {
  // "server-only" throws outside a React Server environment; in unit tests it's a no-op.
  if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const base = root + specifier.slice(2);
    const file = [".ts", ".tsx", "/index.ts"].map((e) => base + e).find((p) => existsSync(p)) ?? `${base}.ts`;
    return next(pathToFileURL(file).href, context);
  }
  // Extensionless relative imports inside the app ("./env") resolve like the bundler does.
  if (specifier.startsWith(".") && context.parentURL?.startsWith("file:") && !/\.[cm]?[jt]sx?$/.test(specifier)) {
    const base = fileURLToPath(new URL(specifier, context.parentURL));
    const file = [".ts", ".tsx", "/index.ts"].map((e) => base + e).find((p) => existsSync(p));
    if (file) return next(pathToFileURL(file).href, context);
  }
  return next(specifier, context);
}
