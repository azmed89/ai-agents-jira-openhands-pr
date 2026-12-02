import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./validate-jira-dispatch.mjs", import.meta.url));
const marker = "PRIVATE_PAYLOAD_TEXT";
const dispatch = {
  event_type: "jira-ai-task",
  client_payload: { ticket: " DEMO-1 ", summary: marker },
};

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  assert.ifError(result.error);
  return result;
}

function fixture(t, contents) {
  const dir = mkdtempSync(join(tmpdir(), "jira-dispatch-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "dispatch payload.json");
  if (contents !== undefined) writeFileSync(path, contents);
  return { dir, path };
}

function assertRejected(result, message) {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, message);
  assert.doesNotMatch(result.stderr, new RegExp(marker));
}

test("prints only the normalized Jira issue key for a valid dispatch", (t) => {
  const { path } = fixture(t, JSON.stringify(dispatch));
  const result = run(path);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "DEMO-1\n");
  assert.equal(result.stderr, "");
});

test("accepts the MIT-9 n8n smoke-test dispatch and prints only its issue key", (t) => {
  const { path } = fixture(t, JSON.stringify({
    event_type: "jira-ai-task",
    client_payload: {
      ticket: "MIT-9",
      summary: "Second OpenHands n8n test",
      criteria: "Second OpenHands n8n test",
    },
  }));
  const result = run(path);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "MIT-9\n");
  assert.equal(result.stderr, "");
});

test("accepts the MIT-10 n8n smoke-test dispatch and prints only its issue key", (t) => {
  const { path } = fixture(t, JSON.stringify({
    event_type: "jira-ai-task",
    client_payload: {
      ticket: "MIT-10",
      summary: "Third OpenHands n8n test",
      criteria: "Third OpenHands n8n test",
    },
  }));
  const result = run(path);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "MIT-10\n");
  assert.equal(result.stderr, "");
});

test("accepts the MIT-11 n8n smoke-test dispatch and prints only its issue key", (t) => {
  const { path } = fixture(t, JSON.stringify({
    event_type: "jira-ai-task",
    client_payload: {
      ticket: "MIT-11",
      summary: "MIT-11 Forth OpenHands n8n test",
      criteria: "MIT-11 Forth OpenHands n8n test",
    },
  }));
  const result = run(path);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "MIT-11\n");
  assert.equal(result.stderr, "");
});

test("prints only the MIT-13 issue key for the Jira dispatch", (t) => {
  const { path } = fixture(t, JSON.stringify({
    event_type: "jira-ai-task",
    client_payload: {
      ticket: "MIT-13",
      summary: "Add a local Jira dispatch payload validator",
      criteria: "Validate a local dispatch file and print only its Jira issue key.",
    },
  }));
  const result = run(path);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "MIT-13\n");
  assert.equal(result.stderr, "");
});

test("requires exactly one path", (t) => {
  const { path } = fixture(t, JSON.stringify(dispatch));
  assertRejected(run(), /Usage:/);
  assertRejected(run(path, marker), /Usage:/);
});

test("rejects missing files and directories", (t) => {
  const { dir, path } = fixture(t);
  assertRejected(run(path), /read/i);
  assertRejected(run(dir), /read/i);
});

test("rejects malformed JSON without echoing it", (t) => {
  const { path } = fixture(t, `{"event_type": ${marker}}`);
  assertRejected(run(path), /JSON/);
});

test("rejects missing or wrong event types and non-object JSON", (t) => {
  for (const event of [
    { client_payload: dispatch.client_payload },
    { ...dispatch, event_type: marker },
    null,
    [],
  ]) {
    const { path } = fixture(t, JSON.stringify(event));
    assertRejected(run(path), /jira-ai-task/);
  }
});

test("rejects invalid Jira task fields without echoing them", (t) => {
  for (const client_payload of [
    undefined,
    { ...dispatch.client_payload, ticket: marker },
    { ...dispatch.client_payload, summary: `First line\n${marker}` },
    { ...dispatch.client_payload, criteria: { text: marker } },
  ]) {
    const { path } = fixture(t, JSON.stringify({ ...dispatch, client_payload }));
    assertRejected(run(path), /invalid Jira task fields/i);
  }
});
