import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workflow = JSON.parse(await readFile(new URL('./jira-to-openhands.draft.json', import.meta.url)));
const code = workflow.nodes.find((node) => node.name === 'Validate and prepare').parameters.jsCode;
const validate = (body, repository = 'example-org/example-repo') =>
  new Function('$json', '$env', code)(
    { body },
    { GITHUB_REPOSITORY: repository },
  );

test('valid task builds a bounded branch and preserves quoted multiline criteria', () => {
  const input = { ticket: 'MIT-100', summary: 'Fix "quote" handling', criteria: 'first\nsecond' };
  const result = validate(input)[0].json;
  assert.equal(result.branch, 'agent/MIT-100');
  assert.match(result.conversation_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(result.prompt.includes(JSON.stringify(input)));
});

test('accepts a new valid MIT key and rejects malformed keys, blank summaries and malformed criteria', () => {
  for (const body of [
    { ticket: 'OTHER-101', summary: 'test' },
    { ticket: 'MIT-0', summary: 'test' },
    { ticket: 'MIT-100', summary: '  ' },
    { ticket: 'MIT-100', summary: 'test', criteria: {} },
  ]) assert.throws(() => validate(body), /Invalid Jira task/);
});

test('draft remains inactive and accepts the comparison ticket keys without a trial allowlist', () => {
  assert.equal(workflow.active, false);
  for (const ticket of ['MIT-12', 'MIT-13', 'MIT-100']) {
    const result = validate({ ticket, summary: 'test task' })[0].json;
    assert.equal(result.branch, `agent/${ticket}`);
  }
  assert.match(code, /For this ticket, edit README\.md only/);
  assert.match(code, /For this ticket, limit edits to scripts\//);
});

test('uses the configured repository in the clone prompt', () => {
  const repository = 'different-owner/future-sandbox';
  const result = validate({ ticket: 'MIT-22', summary: 'future task' }, repository)[0].json;
  assert.ok(result.prompt.includes(`https://github.com/${repository}.git`));
  assert.doesNotMatch(result.prompt, /azmed89\/ai-agents-jira-openhands-pr/);
});

test('rejects a missing or malformed configured repository', () => {
  for (const repository of ['', 'https://github.com/owner/repo', 'owner']) {
    assert.throws(
      () => validate({ ticket: 'MIT-22', summary: 'task' }, repository),
      /GITHUB_REPOSITORY is not configured/,
    );
  }
});
