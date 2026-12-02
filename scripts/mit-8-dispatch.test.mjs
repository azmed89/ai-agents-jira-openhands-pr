import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./validate-jira-dispatch.mjs", import.meta.url));
const dispatch = {
  event_type: "jira-ai-task",
  client_payload: {
    ticket: "MIT-8",
    summary: "First OpenHands n8n test",
    criteria: "First test",
  },
};

function checkDispatch(t, relativePath) {
  const dir = mkdtempSync(join(tmpdir(), "jira-dispatch-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filename = "dispatch payload.json";
  const path = join(dir, filename);
  writeFileSync(path, JSON.stringify(dispatch));

  const result = spawnSync(process.execPath, [cli, relativePath ? filename : path], {
    cwd: relativePath ? dir : undefined,
    encoding: "utf8",
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "MIT-8\n");
  assert.equal(result.stderr, "");
}

test("accepts the MIT-8 n8n smoke-test dispatch and prints only its issue key", (t) => {
  checkDispatch(t, false);
});

test("accepts the MIT-8 dispatch by relative path from outside the checkout", (t) => {
  checkDispatch(t, true);
});
