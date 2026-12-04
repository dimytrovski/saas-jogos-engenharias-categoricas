import { NextResponse } from "next/server";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";

export const runtime = "nodejs";

const DEFAULT_REPOSITORY =
  "dimytrovski/saas-jogos-engenharias-categoricas";
const GITHUB_API = "https://api.github.com";

interface GitHubRepository {
  full_name: string;
  html_url: string;
  default_branch: string;
}

interface GitHubBranch {
  name: string;
  commit: { sha: string };
}

interface GitHubCommit {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author?: { name?: string; date?: string } | null;
  };
  author?: { login?: string } | null;
}

interface GitHubCheckRun {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  started_at: string | null;
  completed_at: string | null;
}

interface GitHubCheckRuns {
  total_count: number;
  check_runs: GitHubCheckRun[];
}

interface GitHubWorkflowRun {
  id: number;
  name: string;
  head_branch: string;
  head_sha: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
}

interface GitHubWorkflowRuns {
  total_count: number;
  workflow_runs: GitHubWorkflowRun[];
}

interface GitHubDeployment {
  id: number;
  environment: string;
  sha: string;
  ref: string;
  created_at: string;
  statuses_url: string;
}

interface GitHubDeploymentStatus {
  state: string;
  environment_url: string | null;
  log_url: string | null;
  description: string | null;
  created_at: string;
}

class GitHubApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string
  ) {
    super(code);
  }
}

function getRepositoryPath(): string {
  const repository =
    process.env.GITHUB_REPOSITORY?.trim() || DEFAULT_REPOSITORY;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new GitHubApiError(500, "invalid_repository_configuration");
  }

  const [owner, name] = repository.split("/");
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

async function fetchGitHubJson<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${GITHUB_API}${path}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "SynStrom-SaaS",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new GitHubApiError(504, "github_api_timeout");
    }
    throw new GitHubApiError(502, "github_api_unreachable");
  }

  if (!response.ok) {
    const rateLimitRemaining = response.headers.get("x-ratelimit-remaining");
    if (response.status === 403 && rateLimitRemaining === "0") {
      throw new GitHubApiError(429, "github_rate_limited");
    }
    throw new GitHubApiError(response.status, "github_api_request_failed");
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new GitHubApiError(502, "github_api_invalid_response");
  }
}

function warningCode(error: unknown): string {
  if (error instanceof GitHubApiError) return error.code;
  return "github_api_request_failed";
}

async function fetchOptional<T>(
  section: string,
  path: string,
  warnings: Record<string, string>
): Promise<T | null> {
  try {
    return await fetchGitHubJson<T>(path);
  } catch (error) {
    warnings[section] = warningCode(error);
    console.error(`[GitHub Integration] ${section} data unavailable.`, {
      code: warningCode(error),
      status: error instanceof GitHubApiError ? error.status : undefined,
    });
    return null;
  }
}

export async function GET() {
  const user = await getCurrentAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const repositoryPath = getRepositoryPath();
    const [repository, rawBranches, rawCommits] = await Promise.all([
      fetchGitHubJson<GitHubRepository>(repositoryPath),
      fetchGitHubJson<GitHubBranch[]>(`${repositoryPath}/branches?per_page=10`),
      fetchGitHubJson<GitHubCommit[]>(`${repositoryPath}/commits?per_page=8`),
    ]);

    if (
      !repository.full_name ||
      !repository.html_url ||
      !repository.default_branch ||
      !Array.isArray(rawBranches) ||
      !Array.isArray(rawCommits)
    ) {
      throw new GitHubApiError(502, "github_api_invalid_response");
    }

    const warnings: Record<string, string> = {};
    const latestSha = rawCommits[0]?.sha;
    const [checks, workflowRuns, rawDeployments] = await Promise.all([
      latestSha
        ? fetchOptional<GitHubCheckRuns>(
            "checks",
            `${repositoryPath}/commits/${encodeURIComponent(latestSha)}/check-runs?per_page=20`,
            warnings
          )
        : Promise.resolve({ total_count: 0, check_runs: [] }),
      fetchOptional<GitHubWorkflowRuns>(
        "workflows",
        `${repositoryPath}/actions/runs?per_page=5`,
        warnings
      ),
      fetchOptional<GitHubDeployment[]>(
        "deployments",
        `${repositoryPath}/deployments?per_page=5`,
        warnings
      ),
    ]);

    const deployments = await Promise.all(
      (rawDeployments ?? []).slice(0, 3).map(async (deployment) => {
        const statuses = await fetchOptional<GitHubDeploymentStatus[]>(
          `deployment_${deployment.id}`,
          `${repositoryPath}/deployments/${deployment.id}/statuses?per_page=1`,
          warnings
        );
        const latestStatus = Array.isArray(statuses) ? statuses[0] : undefined;
        return {
          id: deployment.id,
          environment: deployment.environment,
          sha: deployment.sha,
          ref: deployment.ref,
          createdAt: deployment.created_at,
          status: latestStatus?.state ?? null,
          description: latestStatus?.description ?? null,
          environmentUrl: latestStatus?.environment_url ?? null,
          logUrl: latestStatus?.log_url ?? null,
          statusError: warnings[`deployment_${deployment.id}`] ?? null,
        };
      })
    );

    const data = {
      repository: {
        fullName: repository.full_name,
        url: repository.html_url,
        defaultBranch: repository.default_branch,
      },
      branches: rawBranches.map((branch) => ({
        name: branch.name,
        sha: branch.commit.sha,
      })),
      commits: rawCommits.map((commit) => ({
        sha: commit.sha,
        shortSha: commit.sha.slice(0, 7),
        message: commit.commit.message.split("\n")[0].slice(0, 200),
        author:
          commit.author?.login || commit.commit.author?.name || "Autor desconhecido",
        createdAt: commit.commit.author?.date ?? null,
        url: commit.html_url,
      })),
      checks: checks
        ? {
            totalCount: checks.total_count,
            items: checks.check_runs.map((check) => ({
              id: check.id,
              name: check.name,
              status: check.status,
              conclusion: check.conclusion,
              url: check.html_url,
              startedAt: check.started_at,
              completedAt: check.completed_at,
            })),
          }
        : null,
      workflows: workflowRuns
        ? {
            totalCount: workflowRuns.total_count,
            items: workflowRuns.workflow_runs.map((run) => ({
              id: run.id,
              name: run.name,
              branch: run.head_branch,
              sha: run.head_sha.slice(0, 7),
              status: run.status,
              conclusion: run.conclusion,
              url: run.html_url,
              createdAt: run.created_at,
            })),
          }
        : null,
      deployments:
        rawDeployments === null
          ? null
          : deployments,
      warnings,
      fetchedAt: new Date().toISOString(),
    };

    return NextResponse.json(
      { ok: true, data },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const code = warningCode(error);
    const status =
      error instanceof GitHubApiError
        ? error.status === 429
          ? 429
          : error.status === 504
            ? 504
            : error.status === 500
              ? 500
              : 502
        : 502;
    console.error("[GitHub Integration] Repository status unavailable.", {
      code,
      status,
    });
    return NextResponse.json(
      {
        ok: false,
        error: "Não foi possível carregar o estado do GitHub.",
        code,
      },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }
}
