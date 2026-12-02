# Local n8n setup

See [recreate-jira-openhands.md](recreate-jira-openhands.md) for the complete Jira-to-OpenHands configuration and MIT-8 results.
See [recreate-route2-jira-openhands.md](recreate-route2-jira-openhands.md) for the separately configured Route 2 n8n webhook and the MIT-9 and MIT-10 results.
See [recreate-pr-reporting.md](recreate-pr-reporting.md) for the GitHub PR webhook, raw-body signature validation, Jira and Slack reporting, deduplication, retry behavior, and the verified MIT-11 reporting run.

Start both services for the first time with `..\openhands\Start-Stack.ps1`. Normal starts use `docker compose up -d` from the repository root. The root Compose file includes this n8n service and `../openhands/compose.yml`. n8n listens on http://localhost:5678 and Agent Canvas on http://localhost:8000/canvas/. See [the stack guide](../openhands/README.md). The workflow in `webhook-smoke.json` checks synthetic ticket payloads and does not start an agent or send notifications.

The root `.env` configures `GITHUB_REPOSITORY` and the OpenHands-only `GH_TOKEN`. This n8n service reads its notification secrets from the ignored `n8n/.env` file; n8n does not receive `GH_TOKEN`. The data volume is the existing external `n8n_n8n_data` volume. Compose passes `GITHUB_REPOSITORY` into n8n so Code nodes can read it as `$env.GITHUB_REPOSITORY`.

The smoke workflow was imported and published locally as `route1SmokeTest`. Its production webhook is `POST http://localhost:5678/webhook/route1-smoke`. For example:

```powershell
$body = @{ ticket = 'MIT-100'; summary = 'Synthetic task'; criteria = "First`nSecond" } | ConvertTo-Json -Compress
Invoke-RestMethod -Uri http://localhost:5678/webhook/route1-smoke -Method Post -ContentType 'application/json' -Body $body
```

The included Compose services place Canvas and n8n on the same network, so n8n reaches Canvas at `http://route1-agent-canvas:8000`. The Jira trigger and OpenHands launch have been tested with MIT-8. GitHub signature verification and Jira/Slack reporting are handled by the separate **Reporting PR** workflow documented in [recreate-pr-reporting.md](recreate-pr-reporting.md).

## Canvas API preflight

The local server accepts `POST /api/conversations` authenticated with its session key. `canvas-preflight.py` starts a harmless conversation using the saved Codex subscription agent profile. It reads the session key inside the Canvas container without printing it:

```powershell
Get-Content -Raw .\canvas-preflight.py | docker exec -i route1-agent-canvas python -
```

The successful Codex profile preflight created conversation `824c013a-abfe-42bb-a5b1-2af6d24b9733`. Its events show a terminal call and the conversation finished.

The `route1_runs` data table tracks ticket, conversation ID, branch, and status. The checked-in workflow exports accept valid `MIT-<number>` issue keys; there is no longer a fixed MIT-8/MIT-9/MIT-10 trial allowlist. They use the existing Codex subscription agent profile. Production executions in this n8n instance are serialized to prevent duplicate deliveries racing through the table check. A synthetic concurrent test produced one conversation and one duplicate response.

For the Route 1 vs Route 2 comparison tasks MIT-12 (README change) and MIT-13 (CLI validator), use the [comparison run log](../plans/mit-12-13-comparison-log.md). The checked-in Jira workflow exports accept these valid task keys; the reporter Code node source is [`reporting-pr-code.js`](reporting-pr-code.js) and filters PRs using the configured repository. Published workflows are stored in the n8n data volume, so importing updated workflow definitions and publishing them is a separate step after changing repositories or workflow logic.

The public Jira webhook uses header `X-Route1-Token`; the value is stored in the n8n volume at `/home/node/.n8n/route1-jira-webhook-token`. The separate GitHub PR reporter uses a GitHub webhook signature and is documented in [recreate-pr-reporting.md](recreate-pr-reporting.md). An authenticated invalid request to the Jira trigger currently causes a failed execution but may receive HTTP 200; inspect n8n executions for validation failures until this is corrected.
