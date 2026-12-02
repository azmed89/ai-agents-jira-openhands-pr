# OpenHands Jira dispatch sandbox

This private repository is the manual Route 1 trial for a Jira-to-PR agent. The starting parser and tests match the Route 2 code baseline before the payload-validator change.

A synthetic dispatch payload uses this shape.

```json
{"event_type":"jira-ai-task","client_payload":{"ticket":"DEMO-1","summary":"Validate a sample dispatch","criteria":"Accept a JSON file and print its issue key."}}
```

Run the baseline suite with `node --test .github/jira-agent/task.test.mjs`.

This change was made by the Jira-triggered Codex workflow.
