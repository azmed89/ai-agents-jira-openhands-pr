import { readFile, writeFile } from 'node:fs/promises';

const path = new URL('./jira-to-openhands.draft.json', import.meta.url);
const workflow = JSON.parse(await readFile(path));
const check = workflow.nodes.find((node) => node.name === 'Only new tickets');
check.alwaysOutputData = true;

if (!workflow.nodes.some((node) => node.name === 'Check agent profile')) {
  workflow.nodes.push({
    id: 'profiles', name: 'Get agent profiles', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2,
    position: [300, -200],
    parameters: { url: 'http://route1-agent-canvas:8000/api/agent-profiles', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', options: {} },
    credentials: { httpHeaderAuth: { id: 'route1CanvasKey', name: 'Route 1 Canvas session' } },
  });
  workflow.nodes.push({
    id: 'profile-check', name: 'Check agent profile', type: 'n8n-nodes-base.code', typeVersion: 2,
    position: [400, -200],
    parameters: { jsCode: `const profile = ($json.profiles || []).find(p => p.id === '8012c775-52ea-49e2-95cd-801e01ab60c2');\nif (!profile || profile.agent_kind !== 'openhands' || profile.llm_profile_ref !== 'gpt-6.2-sol') throw new Error('Codex subscription profile is not selected');\nreturn [{json:$('Validate and prepare').first().json}];` },
  });
}
workflow.connections['Validate and prepare'] = { main: [[{ node: 'Get agent profiles', type: 'main', index: 0 }]] };
workflow.connections['Get agent profiles'] = { main: [[{ node: 'Check agent profile', type: 'main', index: 0 }]] };
workflow.connections['Check agent profile'] = { main: [[{ node: 'Only new tickets', type: 'main', index: 0 }]] };

if (!workflow.nodes.some((node) => node.name === 'Is new ticket')) {
  workflow.nodes.push({
    id: 'is-new', name: 'Is new ticket', type: 'n8n-nodes-base.if', typeVersion: 2.2,
    position: [550, 0],
    parameters: { conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 },
      conditions: [{ id: 'new-ticket', leftValue: '={{ $json.ticket || "" }}', rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }], combinator: 'and' }, options: {} },
  });
  workflow.nodes.push({
    id: 'duplicate', name: 'Respond duplicate', type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.4,
    position: [770, 220],
    parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify({status: "already_received", ticket: $("Validate and prepare").first().json.ticket}) }}', options: { responseCode: 200 } },
  });
}
workflow.connections['Only new tickets'] = { main: [[{ node: 'Is new ticket', type: 'main', index: 0 }]] };
workflow.connections['Is new ticket'] = { main: [[{ node: 'Reserve ticket', type: 'main', index: 0 }], [{ node: 'Respond duplicate', type: 'main', index: 0 }]] };
await writeFile(path, JSON.stringify(workflow, null, 2) + '\n');
