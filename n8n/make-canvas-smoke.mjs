import { readFile, writeFile } from 'node:fs/promises';

const workflow = JSON.parse(await readFile(new URL('./jira-to-openhands.draft.json', import.meta.url)));
const find = (name) => workflow.nodes.find((node) => node.name === name);
workflow.id = 'route1CanvasSmoke';
workflow.name = 'Route 1 - Canvas integration smoke test';
find('Jira webhook').parameters.path = 'route1-canvas-smoke';
find('Jira webhook').webhookId = 'route1-canvas-smoke';
find('Validate and prepare').parameters.jsCode = `
const id = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = Math.random() * 16 | 0;
  return (c === 'x' ? r : (r & 3 | 8)).toString(16);
});
return [{json:{ticket:'SMOKE-2',conversation_id:id,branch:'agent/SMOKE-2',status:'reserved',prompt:"Run the terminal command printf 'n8n-route1-ok\\\\n' and report the output. Do not modify files."}}];
`;
await writeFile(new URL('./canvas-smoke.generated.json', import.meta.url), JSON.stringify(workflow, null, 2));
