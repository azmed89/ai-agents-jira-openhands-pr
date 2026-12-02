const crypto = require('crypto');
const item = $input.first();
const signature = item.json.headers?.['x-hub-signature-256'] ?? '';
const secret = $env.GITHUB_WEBHOOK_SECRET;

if (!secret) {
  throw new Error('GITHUB_WEBHOOK_SECRET is not configured.');
}

if (!/^sha256=[0-9a-f]{64}$/i.test(signature)) {
  throw new Error('Missing or invalid GitHub signature header.');
}

const encodedBody = item.binary?.data?.data;
if (!encodedBody) {
  throw new Error('Raw request body is missing from the Webhook output.');
}

const rawBody = Buffer.from(encodedBody, 'base64');
const expected = Buffer.from(
  `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`,
  'utf8',
);
const received = Buffer.from(signature, 'utf8');

if (
  expected.length !== received.length ||
  !crypto.timingSafeEqual(expected, received)
) {
  throw new Error('GitHub webhook signature verification failed.');
}

// Parse only after verifying the original bytes.
const payload = JSON.parse(rawBody.toString('utf8'));

const allowedRepository = $env.GITHUB_REPOSITORY;
if (!allowedRepository || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(allowedRepository)) {
  throw new Error('GITHUB_REPOSITORY is not configured as owner/repo.');
}

const branch = payload.pull_request?.head?.ref ?? '';
const ticketMatch = branch.match(/^agent\/(MIT-[1-9][0-9]*)$/);
const prUrl = payload.pull_request?.html_url ?? '';

if (
  payload.action !== 'opened' ||
  payload.repository?.full_name !== allowedRepository ||
  !ticketMatch ||
  !prUrl
) {
  return [];
}

return [{
  json: {
    deliveryId: item.json.headers?.['x-github-delivery'] ?? '',
    ticket: ticketMatch[1],
    prUrl,
    prTitle: payload.pull_request.title ?? '',
    draft: payload.pull_request.draft ?? false,
  },
}];
