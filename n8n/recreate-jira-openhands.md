# Recreate the Jira → n8n → OpenHands workflow

This guide records the setup used for MIT-8 on 29 November 2026. A Jira label triggers a local n8n workflow, which starts an OpenHands conversation using the connected ChatGPT subscription. OpenHands clones the private sandbox repository, runs tests, pushes a branch, and opens a draft pull request.

The setup below reproduces the Jira trigger and PR creation portion of the loop. GitHub webhook verification and Jira/Slack reporting run in the separate **Reporting PR** workflow; see [recreate-pr-reporting.md](recreate-pr-reporting.md).

## MIT-8 result

- [PR #2](https://github.com/azmed89/ai-agents-jira-openhands-pr/pull/2) was merged into `main` from `agent/MIT-8` at 20:46:38 UTC. Its head at verification was `d62c155b10ddb81ba386840f875fa1eb7d011eaa`.
- The n8n launch execution started at 20:34:43 UTC and succeeded in 2.392 seconds. The PR was created at 20:35:53 UTC, approximately 70 seconds after the n8n execution started. This is not the label-to-n8n trigger latency.
- The agent reported 10 passing tests. An independent Node.js 22.23.5 container run against the clean checkout at that PR head also passed 10/10. GitHub reported no CI checks for the PR.
- The change adds a test with the MIT-8 payload to the existing CLI test suite. The PR's test exercises the validator locally; it does not itself exercise the live n8n webhook. Review the diff before merging.

## 1. Prerequisites

- Windows, Docker Desktop with the Linux engine running, Git, and an ngrok account. Keep the machine awake during a run.
- A private GitHub sandbox repository and a fine-grained token scoped to it with **Contents** and **Pull requests** write access. The current repo is `azmed89/ai-agents-jira-openhands-pr`.
- The root `compose.yml`, service files in `n8n/compose.yml` and `openhands/compose.yml`, and an ignored `n8n/.env` containing the n8n notification settings.
- An OpenHands Canvas profile signed in to ChatGPT and configured to use a supported Codex model. The working profile was named `gpt-6.2-sol`; the workflow checks this name. Model availability can differ between accounts.

## 2. Start OpenHands and n8n

From the repository root in PowerShell, perform first-time setup with the bootstrap script. It prompts for `GITHUB_REPOSITORY` (default `azmed89/ai-agents-jira-openhands-pr`) and a masked fine-grained GitHub token. It stores them in the ignored, ACL-protected root `.env` and starts both Compose services.

```powershell
Set-Location 'C:\laragon\www\my-stack\ai-agents-jira-openhands-pr'
.\openhands\Start-Stack.ps1
```

For later starts, run the root Compose file directly:

```powershell
Set-Location 'C:\laragon\www\my-stack\ai-agents-jira-openhands-pr'
docker compose up -d
docker compose ps
```

The root Compose file includes both service definitions and uses project name `n8n` to reuse the current network. n8n uses the external `n8n_n8n_data` volume and OpenHands uses `route1-openhands-data`; both are preserved by `docker compose down`. The OpenHands `/projects` mount resolves to `openhands/projects/`. Both web UIs remain loopback-bound. n8n reads notification settings from `n8n/.env`; the root `GITHUB_REPOSITORY` setting is passed to both services and `GH_TOKEN` is passed only to OpenHands.

To point the stack at another repository, update `GITHUB_REPOSITORY` and replace `GH_TOKEN` in the root `.env` with a fine-grained token scoped to that repository, then run `docker compose up -d`. The configured repository is used by the coding prompt and PR reporter. Keep both `.env` files private and untracked.

## 3. Create the n8n tracking table

In n8n, open **Data tables → Create data table** in the same project that will own the workflow. Name it `route1_runs`. Add these four columns, each with type **String**:

```text
ticket
conversation_id
branch
status
```

The workflow checks for an existing ticket and writes a `reserved` row before calling Canvas. The table does not have a unique constraint, so keep the production concurrency limit at 1 for this implementation. The status currently stays `reserved`; it is not an agent-completion indicator. A duplicate returns `already_received` and does not start a second conversation.

## 4. Create the two n8n credentials

Create two **Header auth** credentials in n8n:

1. **Route 1 Jira webhook secret** — header name `X-Route1-Token`; value is a long, randomly generated secret that you also enter in the Jira rule. Store it securely and keep it out of the repository and issue descriptions.
2. **Route 1 Canvas session** — header name `X-Session-API-Key`; value is the Canvas session key. On this setup it can be displayed locally with the following command. Copy it directly into the n8n credential and avoid sharing it in chat or logs.

   ```powershell
   docker exec route1-agent-canvas cat /home/openhands/.openhands/agent-canvas/api-key.txt
   ```

For the current installation, the Jira webhook secret was also saved in the n8n volume. To copy the existing value into Jira locally:

```powershell
docker exec n8n-n8n-1 cat /home/node/.n8n/route1-jira-webhook-token
```

If Canvas is recreated with a different session key, update the n8n Canvas credential. Keep the n8n volume and its encryption key together when backing up or migrating the instance.

## 5. Import and configure the workflow

In the n8n editor, import `jira-to-openhands.draft.json` from this directory. The export contains workflow structure and credential references, not the credential values. After importing into a new instance, open the listed nodes and reselect the credentials created in the previous step:

- **Jira webhook** uses **Route 1 Jira webhook secret** and listens for `POST` at `jira-ai-task`. It uses **Respond to Webhook** mode.
- **Get agent profiles** and **Start OpenHands** use **Route 1 Canvas session**. Their base URL is `http://route1-agent-canvas:8000`.
- Both Data Table nodes select `route1_runs` by name. Check that n8n resolves it in the workflow's project.

The `Check agent profile` code and the JSON body in `Start OpenHands` contain the Canvas agent profile ID `8012c775-52ea-49e2-95cd-801e01ab60c2`. That is specific to the current Canvas volume. On a recreated instance, get the new ID without printing the session key:

```powershell
docker exec route1-agent-canvas python -c "import json,urllib.request,pathlib; k=pathlib.Path('/home/openhands/.openhands/agent-canvas/api-key.txt').read_text().strip(); r=urllib.request.Request('http://127.0.0.1:8000/api/agent-profiles',headers={'X-Session-API-Key':k}); print(json.dumps(json.load(urllib.request.urlopen(r)),indent=2))"
```

Replace the ID in both nodes with the default native OpenHands profile ID. Confirm that the profile references `gpt-6.2-sol`, or update the profile-name check if you deliberately use another connected subscription profile. Launching with the saved agent profile allows Canvas to resolve its subscription authentication.

The **Validate and prepare** node accepts any valid `MIT-<number>` issue key; the earlier fixed trial allowlist has been removed for the comparison. It checks the key, nonempty summary, and optional text criteria, then constructs branch `agent/<ticket>` and passes the Jira fields as JSON task data. It reads `GITHUB_REPOSITORY` from the n8n environment to construct the clone URL. For MIT-12 the prompt limits edits to `README.md`; for MIT-13 it limits edits to `scripts/`. Other tasks are told to make the smallest change required by their criteria and avoid secrets and deployment/workflow configuration unless explicitly required.

The main path is:

```text
Jira webhook → Validate and prepare → Get agent profiles → Check agent profile
→ Only new tickets → Is new ticket → Reserve ticket → Start OpenHands → Respond accepted
                                  ↘ Respond duplicate
```

Save and **Publish** the workflow. A successful new launch returns HTTP 202 with the ticket and conversation ID. A repeat delivery returns HTTP 200 with `already_received`. n8n's execution succeeds when it starts the conversation; watch Canvas and GitHub for the agent's final result.

## 6. Expose the webhook and configure Jira

Start your configured ngrok tunnel to local port 5678. For the MIT-8 test the running command was equivalent to:

```powershell
ngrok http 5678
```

The trial URL was `https://your-ngrok-url/webhook/jira-ai-task`. Use the HTTPS address shown by your own running ngrok instance followed by `/webhook/jira-ai-task`; update Jira whenever the address changes. The existing tunnel exposed the n8n editor's login page as well. `ngrok-policy.yml` in this directory is a prepared path restriction, but it was not applied to that existing tunnel.

In the MIT Jira project, create a separate automation rule:

1. Select **Field value changed**, choose **Labels**, and configure the rule to run when `ai-oh-task` is added. Add a label condition if needed for your Jira trigger configuration. The Route 2 label is `ai-task`.
2. Add **Send web request**, method `POST`, and use your ngrok URL ending in `/webhook/jira-ai-task`.
3. Add headers `Content-Type: application/json` and `X-Route1-Token` with the Jira webhook secret from step 4.
4. Set a custom JSON body. `asJsonString` includes the JSON quotes and escapes special characters, so do not add extra quotes around these expressions:

   ```json
   {
     "ticket": {{issue.key.asJsonString}},
     "summary": {{issue.summary.asJsonString}},
     "criteria": {{issue.description.asJsonString}}
   }
   ```

5. Publish the n8n workflow and enable the Jira rule. Add `ai-oh-task` to an allowlisted issue with a nonempty summary and a small, clear coding task in its description. Check the Jira automation audit log and n8n **Executions**.

## 7. Verify and troubleshoot

- An unauthenticated request to the live webhook returned HTTP 403. Do not send the webhook secret in an issue or commit it.
- An authenticated payload with an unapproved ticket or invalid fields currently fails its n8n execution but may still receive HTTP 200. Check **Executions** as well as Jira's web request result. This response behavior needs correction.
- If a launch fails after the ticket is reserved, find its `conversation_id` in `route1_runs` and check Canvas before retrying. Do not delete the row blindly or a retry could launch duplicate work.
- Open the resulting draft PR, verify the diff and test results, and run independent tests against the exact PR head. The MIT-8 command was `node --test .github/jira-agent/task.test.mjs scripts/validate-jira-dispatch.test.mjs` with Node 22.
- Jira comments and Slack notifications are handled by the separate [PR reporting workflow](recreate-pr-reporting.md). MIT-11 confirms one reporting replay reached both destinations; this is not by itself proof of a 3/3 Jira-to-OpenHands reporting trial. Automatic timeout handling remains unimplemented, and human review and merge remain manual.
