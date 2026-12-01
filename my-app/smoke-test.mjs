import { loadModules } from "./core/module-loader.mjs";

const mods = await loadModules();
const lic = await mods.licenses.activateLicense("lic_001");
const tok = mods.streamTokens.issueStreamToken("lic_001", "smart-tv");

console.log({ loaded: Object.keys(mods), lic, tok });
