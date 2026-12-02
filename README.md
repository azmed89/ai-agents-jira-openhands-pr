# OpenHands Jira dispatch sandbox

This repository is the Route 1 trial for a Jira-to-PR agent (public since 2 Dec 2026; private during the trial). The starting parser and tests match the Route 2 code baseline before the payload-validator change.

A synthetic dispatch payload uses this shape.

```json
{"event_type":"jira-ai-task","client_payload":{"ticket":"DEMO-1","summary":"Validate a sample dispatch","criteria":"Accept a JSON file and print its issue key."}}
```

Run the baseline suite with `node --test .github/jira-agent/task.test.mjs`.

## Local n8n + OpenHands stack

The root `compose.yml` includes separate service definitions in `n8n/compose.yml` and `openhands/compose.yml`. For first-time setup on Windows, use [`openhands/Start-Stack.ps1`](openhands/Start-Stack.ps1); later starts use `docker compose up -d` from the repository root. See the [stack setup guide](openhands/README.md) for repository/token configuration, data volumes, and future VPS considerations.
