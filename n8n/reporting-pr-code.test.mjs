import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const code = await readFile(new URL('./reporting-pr-code.js', import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const run = (payload, {
  configuredRepository = 'example-org/example-repo',
  eventRepository = configuredRepository,
  action = 'opened',
} = {}) => {
  const rawBody = Buffer.from(JSON.stringify({
    action,
    repository: { full_name: eventRepository },
    pull_request: {
      head: { ref: 'agent/MIT-12' },
      html_url: `https://github.com/${eventRepository}/pull/42`,
      title: 'MIT-12 docs update',
      draft: true,
    },
    ...payload,
  }));
  const secret = 'test-only-secret';
  const signature = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const item = {
    json: {
      headers: {
        'x-hub-signature-256': signature,
        'x-github-delivery': 'delivery-test-1',
      },
    },
    binary: { data: { data: rawBody.toString('base64') } },
  };
  const execute = new Function('$env', '$input', 'require', code);
  return execute(
    { GITHUB_WEBHOOK_SECRET: secret, GITHUB_REPOSITORY: configuredRepository },
    { first: () => item },
    require,
  );
};

test('accepts opened PRs from a configurable repository and extracts the ticket', () => {
  const result = run({}, {
    configuredRepository: 'new-owner/new-sandbox',
    eventRepository: 'new-owner/new-sandbox',
  })[0].json;
  assert.equal(result.ticket, 'MIT-12');
  assert.equal(result.prUrl, 'https://github.com/new-owner/new-sandbox/pull/42');
  assert.equal(result.deliveryId, 'delivery-test-1');
});

test('filters PRs from a different configured repository and non-opened actions', () => {
  assert.deepEqual(run({}, { eventRepository: 'other-org/other-repo' }), []);
  assert.deepEqual(run({}, { action: 'ready_for_review' }), []);
});

test('requires a valid configured repository before accepting reports', () => {
  const rawBody = Buffer.from(JSON.stringify({
    action: 'opened',
    repository: { full_name: 'example-org/example-repo' },
    pull_request: { head: { ref: 'agent/MIT-12' }, html_url: 'https://example.test/pr/1' },
  }));
  const secret = 'test-only-secret';
  const item = {
    json: { headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}` } },
    binary: { data: { data: rawBody.toString('base64') } },
  };
  const execute = new Function('$env', '$input', 'require', code);
  assert.throws(
    () => execute({ GITHUB_WEBHOOK_SECRET: secret }, { first: () => item }, require),
    /GITHUB_REPOSITORY is not configured/,
  );
});
