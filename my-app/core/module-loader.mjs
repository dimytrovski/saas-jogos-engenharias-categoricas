import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ENV, MODULES } from "../config/modules.manifest.mjs";
const dir = path.dirname(fileURLToPath(import.meta.url));

export async function loadModules() {
  const out = {};
  for (const [k, m] of Object.entries(MODULES)) {
    if (!m.env.includes(ENV)) continue;
    const p = path.resolve(dir, m.path);
    const fb = typeof m.fallback === "function" ? m.fallback() : {};
    if (fs.existsSync(p)) {
      const mod = await import(pathToFileURL(p).href);
      out[k] = { ...fb, ...mod };
    } else if (m.required) {
      throw new Error(`Falta módulo obrigatório: ${k}`);
    } else {
      out[k] = fb;
    }
  }
  return out;
}
