import { appendFileSync, readFileSync } from "node:fs";

export function readTask(eventName, event) {
  const input = eventName === "repository_dispatch" ? event.client_payload : event.inputs;
  const ticket = typeof input?.ticket === "string" ? input.ticket.trim() : "";
  const summary = typeof input?.summary === "string" ? input.summary.trim() : "";
  const criteria = input?.criteria ?? "";

  if (!/^[A-Z][A-Z0-9_]{0,49}-[1-9][0-9]{0,19}$/.test(ticket)) {
    throw new Error("Expected a Jira issue key such as STARTUP-123.");
  }
  if (!summary || summary.length > 255 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(summary)) {
    throw new Error("Expected a single-line Jira summary of up to 255 characters.");
  }
  if (typeof criteria !== "string" || criteria.length > 65536) {
    throw new Error("Expected acceptance criteria as plain text of up to 65,536 characters.");
  }
  return { ticket, summary, criteria };
}

export function readWorkflowTask() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  return readTask(process.env.GITHUB_EVENT_NAME, event);
}

export function writeTaskOutputs() {
  const { ticket, summary } = readWorkflowTask();
  appendFileSync(process.env.GITHUB_OUTPUT, `ticket=${ticket}\nsummary=${summary}\n`);
}
