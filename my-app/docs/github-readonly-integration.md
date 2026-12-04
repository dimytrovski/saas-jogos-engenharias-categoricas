# GitHub read-only bridge

The SynStrom GitHub page reads branches, recent commits, check runs, Actions
runs and deployment statuses for the configured public repository. It does
not create issues, write to GitHub, trigger workflows or deploy code.

## Configuration and access

- The default repository is
  `dimytrovski/saas-jogos-engenharias-categoricas`.
- `GITHUB_REPOSITORY` may override the owner/repository for another public
  repository.
- The API route requires an authenticated SynStrom session. GitHub API calls
  run server-side and are cached for 60 seconds.
- No GitHub token or OAuth grant is required for the current public
  repository. Private repository support needs a separately reviewed
  least-privilege GitHub App or fine-grained read-only token; do not put such a
  token in browser code.

The dashboard links to GitHub for details and shows explicit warnings when an
API section is unavailable or rate-limited. Empty Actions/checks/deployments
mean GitHub returned no records; this bridge does not configure CI or a
deployment provider.

The attached SAP/OPC-UA checklist is an independent industrial integration
plan. The GitHub bridge only reports repository state and does not execute
SAP, OPC-UA, MQTT, Pix or circuit-breaker operations.
