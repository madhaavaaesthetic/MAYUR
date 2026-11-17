import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const base = root + specifier.slice(2);
    const file = [".ts", ".tsx", "/index.ts"].map((e) => base + e).find((p) => existsSync(p)) ?? `${base}.ts`;
    return next(pathToFileURL(file).href, context);
  }
  return next(specifier, context);
}
