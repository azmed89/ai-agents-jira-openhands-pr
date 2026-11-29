import { readFileSync } from "node:fs";
import { readTask } from "../.github/jira-agent/task.mjs";

function fail(message) {
  console.error(message);
  return 1;
}

function main(args) {
  if (args.length !== 1) {
    return fail("Usage: node scripts/validate-jira-dispatch.mjs <json-file>");
  }

  let contents;
  try {
    contents = readFileSync(args[0], "utf8");
  } catch {
    return fail("Unable to read the dispatch file.");
  }

  let event;
  try {
    event = JSON.parse(contents);
  } catch {
    return fail("The dispatch file contains malformed JSON.");
  }

  if (event?.event_type !== "jira-ai-task") {
    return fail("Expected event_type to be jira-ai-task.");
  }

  let ticket;
  try {
    ({ ticket } = readTask("repository_dispatch", event));
  } catch {
    return fail("The dispatch contains invalid Jira task fields.");
  }

  console.log(ticket);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
