# Recreate Route 2 in n8n and Jira

This guide describes the n8n workflow currently named **Route 2 Manual - Jira to OpenHands (draft)**. Despite the word “Manual” in its name, its published trigger is a Jira-compatible HTTP webhook. It starts an OpenHands agent on the local Canvas server using the connected ChatGPT subscription and opens a PR in the private `azmed89/ai-agents-jira-openhands-pr` sandbox.

The earlier Route 2 implementation in `ai-agents-jira-codex-pr` uses GitHub Actions and the Codex SDK. This n8n workflow uses OpenHands and a Codex subscription model. The workflow naming reflects the current n8n setup.

## Verified runs

Both tasks were processed by the published n8n workflow on 1 December 2026. Timestamps below are UTC. The n8n duration measures the launch request, not the full agent run.

| Ticket | n8n launch | Draft PR and merge | Independent Node 22 test |
| --- | --- | --- | --- |
| MIT-9 | [Execution 14](http://localhost:5678/workflow/GFH2KkLtSxY2EKRu/executions/14) succeeded at 17:32:43 in 3.283 s. Canvas conversation `9812384c-8f24-4137-bfeb-48cc51a9d730` finished. | [PR #3](https://github.com/azmed89/ai-agents-jira-openhands-pr/pull/3) opened at 17:34:06 and merged at 17:34:55. Head `bb522f2119d282e00062ba26fda69bc1d9a1be52`. | 11/11 passed. |
| MIT-10 | [Execution 15](http://localhost:5678/workflow/GFH2KkLtSxY2EKRu/executions/15) succeeded at 17:38:19 in 1.793 s. Canvas conversation `007bbfdf-11af-43e8-960c-cd1a2f8e93e2` finished. | [PR #4](https://github.com/azmed89/ai-agents-jira-openhands-pr/pull/4) opened at 17:39:44 and merged at 17:40:16. Head `b088433d94d6360d6a4f353c640d871175b496ba`. | 12/12 passed. |

The independent runs used Node.js 22.23.5 and clean read-only checkouts of the exact PR heads. Both PRs add a test fixture for their Jira payload to `scripts/validate-jira-dispatch.test.mjs`; those tests execute the local CLI. They do not themselves call the live n8n webhook. Neither PR had GitHub status checks reported. Review duration and label-to-n8n latency were not recorded.

### MIT-11 reporting verification

MIT-11 was used as a separate test of the GitHub PR reporting workflow. After correcting expression values, [PR #6](https://github.com/azmed89/ai-agents-jira-openhands-pr/pull/6) was reported to Jira and Slack. The user confirmed both destinations, both `route2_reports` statuses were `sent`, and the PR was reviewed and merged. [Reporting PR execution #24](http://localhost:5678/workflow/StgSGdfiGmeY79KS/executions/24) succeeded at 15:53:10 on 2 December in 1.973 seconds. This is the reporting workflow runtime only; no label-to-n8n latency or OpenHands coding runtime was captured for this replay. Review duration and model cost were not recorded. See [recreate-pr-reporting.md](recreate-pr-reporting.md) for the report workflow setup and troubleshooting history.

An earlier [execution 13](http://localhost:5678/workflow/GFH2KkLtSxY2EKRu/executions/13) failed at **Get Agent Profiles** with an authorization error. The subsequent two launches succeeded. The `route2_runs` rows still say `reserved`; that field is set before launch and is not updated when the PR or agent finishes.

## 1. Start the services

Follow [the Canvas and n8n startup steps](recreate-jira-openhands.md#2-start-openhands-and-n8n). First-time setup runs `openhands/Start-Stack.ps1` from the repository root; later starts use `docker compose up -d`. In this setup, Canvas runs as `route1-agent-canvas`, n8n as `n8n-n8n-1`, and both are on `n8n_default`. Canvas retains its settings in `route1-openhands-data`; n8n retains its data and encryption settings in `n8n_n8n_data`.

The Canvas launcher requests a fine-grained GitHub token with repository **Contents** and **Pull requests** write permissions. The agent uses it to clone, push and create a PR. The selected native OpenHands profile references the connected subscription profile `gpt-6.2-sol`. Both recorded conversations used `openai/gpt-6.2-sol`.

The Compose setting `N8N_CONCURRENCY_PRODUCTION_LIMIT=1` applies to **all production workflows in this n8n instance**. The current duplicate check reads and then inserts a row, so it relies on serialized production executions.

## 2. Create the Route 2 credentials

In n8n create two **Header auth** credentials in the same project as the workflow:

1. **Route 2 Jira webhook secret**. Use header `X-Route2-Token` and the Route 2 random secret also configured in Jira. Use a different value from Route 1. The header name here must exactly match Jira's outgoing header. This name follows the configuration discussed during setup; the Jira rule itself was not inspected for this guide.
2. **Route 2 Canvas session**. Use header `X-Session-API-Key` and the Canvas session key. The Route 1 and Route 2 Canvas credentials may contain the same current Canvas key because they connect to the same server. If Canvas receives a new session key, update both credentials that use it.

To generate a new Jira webhook token in Windows PowerShell, including Windows PowerShell 5.1:

```powershell
$route2Bytes = New-Object byte[] 32
$route2Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$route2Rng.GetBytes($route2Bytes)
$route2Rng.Dispose()
$route2Token = [BitConverter]::ToString($route2Bytes).Replace('-', '').ToLower()
$route2Token | Set-Clipboard
```

Paste the value into the n8n credential and Jira rule. Keep a secure backup. The existing `/home/node/.n8n/route1-jira-webhook-token` file belongs to Route 1; creating a similar file for Route 2 is optional.

The current Canvas key can be displayed locally for entry into n8n:

```powershell
docker exec route1-agent-canvas cat /home/openhands/.openhands/agent-canvas/api-key.txt
```

Treat both values as secrets. Do not put them in issue descriptions, prompts, exported workflow files, or Git commits.

## 3. Create `route2_runs`

In the workflow's n8n project, create a data table named `route2_runs`. Add these String columns:

```text
ticket
conversation_id
branch
status
received_at
pr_url
jira_status
slack_status
```

The current workflow fills only `ticket`, `conversation_id`, `branch`, and `status`. The remaining columns exist for future reporting and are not evidence that reporting ran.

## 4. Import and configure the workflow

Import [route2-jira-openhands.json](route2-jira-openhands.json) in the n8n editor. It is a sanitized, inactive copy of the published workflow. Credential values and instance credential IDs were removed. After import, select the newly created credentials in these nodes:

- **Webhook** uses **Route 2 Jira webhook secret**, method `POST`, path `jira-ai-task-2`, and **Respond to Webhook** mode.
- **Get Agent Profiles** and **Start OpenHands** use **Route 2 Canvas session**. They call `http://route1-agent-canvas:8000`.
- **Only new tickets** and **Reserve ticket** select `route2_runs` by name. The former uses the `rowNotExists` operation and matches the `ticket` column. Check **Always Output Data** is enabled on that node so the duplicate branch can respond.

The workflow uses the following path:

```text
Webhook → Validate and prepare → Get Agent Profiles → Check agent profile
→ Only new tickets → Is new ticket → Reserve ticket → Start OpenHands → Respond accepted
                                  ↘ Respond duplicate
```

The Code node accepts any valid `MIT-<number>` issue key; the trial-specific allowlist has been removed for the comparison. It requires a nonempty summary and optional text criteria. It generates a conversation ID, branch `agent/<ticket>`, and a prompt that treats Jira fields as untrusted task data. MIT-12 is scoped to `README.md` and MIT-13 to `scripts/`; other tickets are scoped to the smallest files needed for their criteria. The agent is told not to change secrets or deployment/workflow files unless required by the task, and to open a draft PR against `main` after tests pass.

The **Check agent profile** code and **Start OpenHands** JSON body reference Canvas agent profile ID `8012c775-52ea-49e2-95cd-801e01ab60c2`. This ID belongs to the current Canvas volume. For a new Canvas installation, obtain its native OpenHands profile ID using the command in [the Route 1 recreation guide](recreate-jira-openhands.md#5-import-and-configure-the-workflow), then update the ID in both nodes. Check that its `llm_profile_ref` is `gpt-6.2-sol`, or update the profile check for your chosen connected subscription model. Never paste the subscription session into the workflow.

Save and publish the workflow. A first successful launch responds with HTTP 202 and the ticket and conversation ID. A duplicate responds with HTTP 200 and `already_received`. A failed launch after reservation needs inspection before retrying: use the conversation ID in `route2_runs` to check Canvas and avoid launching duplicate work.

## 5. Configure Jira Automation

The user configured and tested the Jira rule separately; its exact trigger and audit settings were not available for inspection. To recreate the integration, use a separate rule for your chosen Route 2 label and configure **Send web request** with:

- Method `POST`.
- URL `https://<your-ngrok-host>/webhook/jira-ai-task-2`. The hostname must match the active ngrok tunnel to port 5678 and may change when the tunnel restarts.
- Header `Content-Type: application/json`.
- Header `X-Route2-Token` with the same secret as the Route 2 Jira webhook credential. Match the configured n8n header name exactly.
- Custom JSON body:

```json
{
  "ticket": {{issue.key.asJsonString}},
  "summary": {{issue.summary.asJsonString}},
  "criteria": {{issue.description.asJsonString}}
}
```

The `.asJsonString` values include JSON quotes and escape newlines and quotes in the issue fields. Set the rule to trigger when your chosen label is added, then test with an allowlisted issue. Verify the rule in Jira's audit log and the execution in n8n.

## 6. Verify and review

Open the n8n execution to check that the profile and launch nodes succeeded, then open its recorded Canvas conversation and PR. A successful n8n execution confirms the launch request, while the agent continues asynchronously. Run the PR tests independently against its exact head:

```powershell
node --test .github/jira-agent/task.test.mjs scripts/validate-jira-dispatch.test.mjs
```

Review the diff and merge manually. MIT-9 and MIT-10 were merged; this record does not establish how long the human review took.

This Jira-to-OpenHands workflow does not itself report PRs. The separate **Reporting PR** workflow now handles GitHub webhook validation, Jira comments, and Slack messages; see [recreate-pr-reporting.md](recreate-pr-reporting.md). Automatic timeout handling and a completed three-run end-to-end reporting comparison are not established by the MIT-11 report replay. The existing ngrok tunnel exposed the n8n editor login as well as webhook paths during the earlier test. Authenticated invalid payloads in the analogous Route 1 workflow failed in n8n while returning HTTP 200, so inspect the execution record rather than relying on the web request status alone.
