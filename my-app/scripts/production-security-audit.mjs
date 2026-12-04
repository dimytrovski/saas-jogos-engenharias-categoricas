import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let repoRoot = appRoot;
try {
  repoRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: appRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch {
  repoRoot = appRoot;
}

const commitEnv =
  process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || "";
let commitSha = commitEnv.slice(0, 7) || "source-build";
try {
  commitSha = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch {
  if (!commitSha) commitSha = `build-${Date.now().toString(36)}`;
}

console.log("Production Security & Runtime Audit");
console.log(`- Project Root: ${repoRoot}`);
console.log(`- Commit / Release: ${commitSha}`);
console.log(
  `- Environment: ${process.env.VERCEL ? "Vercel Deployment" : process.env.NODE_ENV || "production"}`
);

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

const sourceExtensions = new Set([
  ".cjs", ".conf", ".config", ".js", ".json", ".jsx", ".mjs", ".ps1", ".sh",
  ".sql", ".ts", ".tsx", ".yaml", ".yml",
]);
const ignoredDirectories = new Set([
  ".git", ".next", "node_modules", ".json-backups", ".ui-text-backups",
  "_diagnostico", "deploy-bundle",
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

function listFiles(root, relativeDirectory = "") {
  const directory = path.join(root, relativeDirectory);
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relativePath = path.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name)) return [];
      return listFiles(root, relativePath);
    }
    return entry.isFile() ? [path.resolve(root, relativePath)] : [];
  });
}

let sourceFiles;
try {
  sourceFiles = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: repoRoot, stdio: ["ignore", "pipe", "ignore"] }
  )
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((entry) => path.resolve(repoRoot, entry));
} catch {
  sourceFiles = listFiles(appRoot);
}

for (const absolutePath of sourceFiles) {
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
