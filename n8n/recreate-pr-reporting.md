# Recreate the n8n GitHub PR reporting workflow

This guide records the separate **Reporting PR** workflow used with the local OpenHands trial. It receives GitHub pull-request webhooks, validates and filters them, then posts the PR link to Jira and Slack. The workflow does not start OpenHands or merge PRs; the Jira-to-OpenHands trigger is documented in [recreate-route2-jira-openhands.md](recreate-route2-jira-openhands.md).

## Verified MIT-11 result

On 2 December 2026, PR [#6 — MIT-11: Add fourth n8n Jira dispatch smoke test](https://github.com/azmed89/ai-agents-jira-openhands-pr/pull/6) was reported to Jira and Slack. The user confirmed both destinations and the `route2_reports` row showed `jira_status=sent` and `slack_status=sent`. The PR was reviewed and merged by the user.

| Measure | Result |
| --- | --- |
| Reporting workflow execution | [Execution #24](http://localhost:5678/workflow/StgSGdfiGmeY79KS/executions/24), succeeded at 15:53:10, 1.973 s |
| Jira comment | Sent; confirmed by user |
| Slack message | Sent; confirmed by user |
| Data-table status | Jira `sent`, Slack `sent`; confirmed by user |
| PR review and merge | Human review completed; PR #6 merged |
| Label-to-n8n latency | N/A for this reporting replay; the event was a GitHub PR webhook redelivery |
| OpenHands coding runtime | Not measured by this reporting execution |
| Review duration / model cost | Not recorded |

Execution #24 measures only the GitHub webhook reporting workflow. It is not the Jira trigger latency or the time OpenHands spent coding. Executions #25 and #26 followed at 15:55:24 and 15:55:25 and succeeded in 55 ms and 31 ms; the successful notification run to use for the MIT-11 report is #24.

## Architecture

```text
Jira label ai-oh-task
  → Jira Automation → n8n Jira-to-OpenHands workflow
  → OpenHands conversation → branch and draft PR

GitHub pull_request webhook
  → n8n Reporting PR workflow
  → validate raw-body HMAC and filter the event
  → upsert route2_reports row
  → post Jira comment and Slack message independently
  → mark each service sent after its request succeeds
```

The Jira trigger and PR reporter are separate workflows. Jira automation and the Jira API use different requests and credentials. The GitHub webhook signature secret is also separate from the Jira-to-n8n `X-Route2-Token`.

## 1. Start n8n and expose the webhook

Start the local n8n stack and the ngrok tunnel using the commands in [the Route 2 recreation guide](recreate-route2-jira-openhands.md#1-start-the-services). Keep the machine awake while the local services and tunnel are in use.

The production GitHub webhook endpoint in the current workflow is:

```text
POST https://<current-ngrok-host>/webhook/route2-pr-report
```

The local n8n URL is `http://localhost:5678/webhook/route2-pr-report`. Use the current public ngrok hostname in GitHub; free ngrok hostnames can change after a restart.

## 2. Create the reporting data table

In the same n8n project as **Reporting PR**, create a data table named `route2_reports` with String columns:

```text
delivery_id
ticket
pr_url
jira_status
slack_status
```

The workflow looks up a row when either the GitHub delivery ID or PR URL matches, then upserts on either condition. The PR URL match deduplicates separate GitHub deliveries for the same PR, such as `opened` followed by `ready_for_review`. Statuses start as `pending`; the corresponding service changes to `sent` only after its HTTP request succeeds.

If an older row contains the literal value `=pending`, the published workflow normalizes it to `pending` before routing the notification. Do not prepend `=` to n8n expression values: in this workflow that caused n8n to store `=pending` as text, so the `pending` checks did not match.

## 3. Configure GitHub's webhook

In the repository configured by `GITHUB_REPOSITORY`, open **Settings → Webhooks → Add webhook** and configure:

1. **Payload URL:** `https://<current-ngrok-host>/webhook/route2-pr-report`.
2. **Content type:** `application/json`.
3. **Secret:** a dedicated random GitHub webhook secret. Enter the same value into the secret source referenced by the n8n Code node. Do not reuse the Jira `X-Route2-Token` unless you deliberately configure both ends that way; separate secrets are recommended.
4. **SSL verification:** enabled.
5. **Events:** select **Let me select individual events**, then **Pull requests** only.
6. Ensure the webhook is active and save it.

In **Recent Deliveries**, a PR notification should arrive with event `pull_request` and action `opened`. Use **Redeliver** on the captured delivery when retrying a failed report; do not redeliver unrelated `ready_for_review`, `converted_to_draft`, `closed`, or `ping` deliveries.

## 4. Configure raw-body HMAC verification in n8n

Open **Reporting PR** and configure its Webhook node as `POST` at path `route2-pr-report`, with **Raw Body** enabled and response handled by **Respond to Webhook**. Allow the built-in `crypto` module in the n8n Code node environment (`NODE_FUNCTION_ALLOW_BUILTIN=crypto`) and restart n8n if that setting changes. Set the **Code in JavaScript** node source to the contents of [`reporting-pr-code.js`](reporting-pr-code.js), then publish the workflow. The source reads `$env.GITHUB_REPOSITORY`, so the same Compose setting controls the repository filter.

In **Code in JavaScript**, verify the signature before parsing JSON:

1. Read the original raw request body and `X-Hub-Signature-256` header.
2. Calculate HMAC-SHA256 over the original bytes with the configured GitHub webhook secret.
3. Compare the supplied and calculated signature with `crypto.timingSafeEqual`; reject a missing or invalid signature.
4. Parse JSON only after verification.

GitHub signs the exact body bytes. Do not serialize the parsed object and verify that new string; whitespace or key ordering can differ from the signed request. Never log or paste the secret or signature into chat, a Jira ticket, Slack, or the repository.

## 5. Filter and normalize pull-request events

After signature verification, accept an event only if all of the following are true:

- `action` is `opened`.
- `repository.full_name` matches the n8n `GITHUB_REPOSITORY` environment value. The root Compose `.env` passes this value to n8n; the same setting is also used by the OpenHands task prompt.
- The head branch must match `agent/MIT-<positive-number>` (for example `agent/MIT-12` or `agent/MIT-13`). The former MIT-8 through MIT-11 trial list is removed so the new comparison tasks can be reported. Keep the repository, signature, and PR URL checks in place.
- `pull_request.html_url` exists.

Extract the ticket key from the branch name and retain the PR URL, title, draft flag, and `X-GitHub-Delivery` header as `delivery_id`. Reject all other events before any Jira or Slack node can run. Extend the branch allowlist deliberately when adding a new trial issue.

## 6. Configure idempotency and per-service status

The current node path is:

```text
Webhook → Code in JavaScript → Get row(s) → Check the delivery
  → Upsert row(s) → Jira pending check → Send Jira Comment → Update row(s)
  → Slack pending check → HTTP Request1 → Update row(s)1
  → Respond to Webhook
```

Keep these rules when recreating or editing the workflow:

- Use `delivery_id` and `pr_url` as the **Any Condition** lookup/upsert keys.
- If a matching row already has both statuses `sent`, stop without sending again.
- If only one status is `sent`, retry only the service still marked `pending`.
- Update Jira's status to `sent` only after Jira returns a successful response. Do the same for Slack.
- Use n8n expressions in expression mode without a literal `=` prefix. For example, use `{{ $json.jira_status }}` and `{{ $json.pr_url }}` as the expression content.

The status values and row-matching expressions matter: if a node stores `=pending` or compares against `=delivery-id`, the workflow can appear successful while skipping notifications or failing to update the existing row.

## 7. Configure Jira comment reporting

The **Send Jira Comment** HTTP Request node posts to Jira Cloud:

```text
POST https://<your-jira-site>.atlassian.net/rest/api/3/issue/<ticket>/comment
```

Configure the node with:

- Basic Auth using the Jira API credential (Jira account email plus an API token with permission to view and comment on the project issue).
- JSON request body with an ADF document. The current comment text is “OpenHands opened a draft PR: ” followed by a link to `pr_url`.
- A normal expression such as `{{ $json.ticket }}` in the URL and an expression returning the ADF object for the body. Do not put a leading `=` inside the expression value.

Use a Jira API token that can access the target project and add comments. An invalid/under-scoped token can surface as 401/403 or a Jira 404 for an issue that exists.

For the separate **Jira → n8n** trigger rule, see [Configure Jira Automation in the Route 2 guide](recreate-route2-jira-openhands.md#5-configure-jira-automation). That rule sends the ticket, summary, and criteria to the OpenHands workflow; it does not report the PR.

## 8. Configure Slack reporting

Create or reuse the incoming webhook for the intended Slack channel and supply its URL to n8n as `SLACK_WEBHOOK_URL` using the environment/secret mechanism enabled on the local n8n container. Keep the webhook URL out of the workflow export and repository.

The **HTTP Request1** node sends a JSON body containing the ticket key and PR URL to that webhook. Configure the URL as an expression referencing `SLACK_WEBHOOK_URL` and the text as an expression using the current ticket and PR URL. Do not include an extra leading `=` in the expression content. A Slack HTTP success must precede the update of `slack_status` to `sent`.

## 9. Configure Jira Automation for OpenHands runs

The separate Jira rule that starts OpenHands should:

1. Trigger when the trial label (`ai-oh-task` in the current Route 1 setup) is added.
2. Send an HTTPS `POST` to the current ngrok URL plus the production path of the Jira-to-OpenHands workflow (the Route 2 path is `/webhook/jira-ai-task-2`).
3. Include `Content-Type: application/json` and `X-Route2-Token` with the matching n8n Header Auth credential.
4. Use JSON-safe Jira smart values so descriptions containing quotes or newlines do not break the request:

   ```json
   {
     "ticket": {{issue.key.asJsonString}},
     "summary": {{issue.summary.asJsonString}},
     "criteria": {{issue.description.asJsonString}}
   }
   ```

5. Check the Jira automation audit log and the **Route 2 Manual - Jira to OpenHands** n8n execution. The Jira automation result confirms the trigger request; the OpenHands and GitHub pages confirm the later agent and PR work.

Use the exact path and token header configured in your own Jira rule and n8n workflow. Route 1 and Route 2 use different webhook secrets; don't copy one route's secret into the other.

## 10. Verify, retry, and troubleshoot

For a successful PR report, verify all three independent signals:

1. **n8n execution:** GitHub event is accepted and the Jira and Slack notification nodes both succeed.
2. **`route2_reports`:** the row has the expected delivery ID, ticket, and PR URL, with both statuses `sent`.
3. **Destinations:** the PR link appears as a comment on the Jira issue and in the configured Slack channel.

If n8n shows **Succeeded** but there is no message, open the execution and inspect which nodes actually ran. A successful Webhook response alone does not mean either notification branch ran. Check status values for the literal `=pending`, check expression fields for accidental `=`, and check Jira/Slack node output before retrying.

For retries, redeliver the same valid GitHub `pull_request` delivery from **Repository → Settings → Webhooks → Recent Deliveries**. The same delivery ID and PR URL should reuse the existing row. If one destination already shows `sent`, only the pending destination should be retried. Do not manually mark a service sent before its HTTP request succeeds.

## Security and local-hosting notes

- Keep the PC awake and leave Docker Desktop, n8n, OpenHands, and ngrok running for local trials.
- A free ngrok hostname may change. Update Jira and GitHub webhook URLs after a tunnel restart.
- The tunnel makes the n8n webhook reachable from the Internet; secure all incoming endpoints and avoid exposing the editor unnecessarily.
- Back up the n8n data volume and its encryption key together. Credential values are not included in a workflow export.
- Review and merge PRs manually. The reporting workflow does not approve or merge changes.
