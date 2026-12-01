import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  cwd: appRoot,
  encoding: "utf8",
}).trim();
const dockerIgnore = readFileSync(path.join(appRoot, ".dockerignore"), "utf8");
const gitIgnore = readFileSync(path.join(appRoot, ".gitignore"), "utf8");
const failures = [];

const dockerRequired = ["certificates/", ".env*", "**/*.pem", "**/*.key", "**/*.p12", "**/*.pfx"];
const gitRequired = ["certificates/", "*.pem", "*.key", "*.p12", "*.pfx", ".env*"];
for (const pattern of dockerRequired) {
  if (!dockerIgnore.split(/\r?\n/).some((line) => line.trim() === pattern)) {
    failures.push(`.dockerignore must exclude ${pattern}`);
  }
}
for (const pattern of gitRequired) {
  if (!gitIgnore.split(/\r?\n/).some((line) => line.trim() === pattern)) {
    failures.push(`.gitignore must exclude ${pattern}`);
  }
}

const list = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
  cwd: repoRoot,
});
const sourceExtensions = new Set([
  ".cjs", ".conf", ".config", ".js", ".json", ".jsx", ".mjs", ".ps1", ".sh",
  ".sql", ".ts", ".tsx", ".yaml", ".yml",
]);
const ignoredDirectories = new Set([
  ".git", ".next", "node_modules", ".ui-text-backups", "_diagnostico", "deploy-bundle",
]);
const sensitiveExtensions = new Set([".cer", ".crt", ".der", ".key", ".p12", ".pem", ".pfx"]);
const secretAssignment =
  /\b([A-Z0-9_.-]*(?:API[_-]?KEY|ACCESS[_-]?TOKEN|CLIENT[_-]?SECRET|WEBHOOK[_-]?SECRET|JWT[_-]?SECRET|PASSWORD|PASSWD|PRIVATE[_-]?KEY)[A-Z0-9_.-]*)\s*[:=]\s*(['"`])([^'"`\r\n]{8,})\2/gi;
const secretFallback =
  /process\.env\.([A-Z0-9_]*(?:API_KEY|TOKEN|SECRET|PASSWORD|PASSWD)[A-Z0-9_]*)\s*\|\|\s*(['"])([^'"\r\n]{8,})\2/gi;
const privateKeyMarker = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
const knownToken = /\b(?:sk_live_|sk_test_|APP_USR-|TEST-)[A-Za-z0-9_-]{16,}/g;
const placeholder = /(process\.env|replace[_ -]|placeholder|example|sample|your[_ -]|\$\{)/i;
const credentialLikeName = /\b(?:sk_live_|sk_test_|APP_USR-|TEST-)[A-Za-z0-9_-]{12,}/g;

function safePath(value) {
  return value.replace(credentialLikeName, "[REDACTED-CREDENTIAL]");
}

for (const entry of list.toString("utf8").split("\0").filter(Boolean)) {
  const absolutePath = path.resolve(repoRoot, entry);
  const relativeAppPath = path.relative(appRoot, absolutePath);
  if (relativeAppPath.startsWith("..") || path.isAbsolute(relativeAppPath)) continue;

  const parts = relativeAppPath.split(path.sep);
  const fileName = parts[parts.length - 1];
  if (parts.some((part) => ignoredDirectories.has(part))) continue;
  if (fileName.startsWith(".env") && fileName !== ".env.example") continue;
  if (parts.includes("certificates") || sensitiveExtensions.has(path.extname(fileName).toLowerCase())) {
    failures.push(`Sensitive certificate/key file must not be tracked or included: ${safePath(relativeAppPath)}`);
    continue;
  }
  if (!sourceExtensions.has(path.extname(fileName).toLowerCase())) continue;

  let fileStat;
  try {
    fileStat = statSync(absolutePath);
  } catch {
    continue;
  }
  if (!fileStat.isFile() || fileStat.size > 2_000_000) continue;

  const lines = readFileSync(absolutePath, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    secretAssignment.lastIndex = 0;
    secretFallback.lastIndex = 0;
    knownToken.lastIndex = 0;
    const assignmentMatch = secretAssignment.exec(line);
    const fallbackMatch = secretFallback.exec(line);
    const hasToken = knownToken.test(line);
    if (privateKeyMarker.test(line)) {
      failures.push(`${safePath(relativeAppPath)}:${index + 1} contains a private-key block`);
    }
    if (assignmentMatch && !placeholder.test(assignmentMatch[3])) {
      failures.push(`${safePath(relativeAppPath)}:${index + 1} contains a literal ${assignmentMatch[1]} value`);
    }
    if (fallbackMatch && !placeholder.test(fallbackMatch[3])) {
      failures.push(`${safePath(relativeAppPath)}:${index + 1} contains a hard-coded fallback for ${fallbackMatch[1]}`);
    }
    if (hasToken) {
      failures.push(`${safePath(relativeAppPath)}:${index + 1} contains a provider token-like value`);
    }
  });
}

if (failures.length > 0) {
  console.error("Production security audit failed:");
  for (const failure of [...new Set(failures)]) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("Production security audit passed: credentials and local certificates are excluded.");
}
