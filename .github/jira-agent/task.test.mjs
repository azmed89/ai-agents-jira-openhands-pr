import assert from "node:assert/strict";
import test from "node:test";
import { readTask } from "./task.mjs";

test("both triggers preserve Jira text as data", () => {
  const task = {
    ticket: "STARTUP-123",
    summary: 'Show a literal "$(date)" in the example',
    criteria: "First line\nSecond line",
  };
  assert.deepEqual(readTask("repository_dispatch", { client_payload: task }), task);
  assert.deepEqual(readTask("workflow_dispatch", { inputs: task }), task);
});

test("manual dispatch allows missing acceptance criteria", () => {
  const inputs = { ticket: "STARTUP-123", summary: "Add a README" };
  assert.deepEqual(readTask("workflow_dispatch", { inputs }), { ...inputs, criteria: "" });
});

test("rejects unsafe branch names, forged output lines, and malformed criteria", () => {
  const inputs = { ticket: "STARTUP-123", summary: "Add a README" };
  for (const override of [
    { ticket: "STARTUP-123/other" },
    { summary: "Add a README\npr_url=spoofed" },
    { criteria: { content: [] } },
  ]) {
    assert.throws(() => readTask("workflow_dispatch", { inputs: { ...inputs, ...override } }));
  }
});
