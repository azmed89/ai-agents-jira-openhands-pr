"""Run inside the Canvas container to check the local conversation API."""

import json
import os
import pathlib
import urllib.error
import urllib.request
import uuid

key_path = pathlib.Path(os.environ.get("OH_SESSION_API_KEY_PATH", "/home/openhands/.openhands/agent-canvas/api-key.txt"))
key = os.environ.get("LOCAL_BACKEND_API_KEY") or key_path.read_text().strip()
conversation_id = str(uuid.uuid4())
body = {
    "conversation_id": conversation_id,
    "workspace": {"kind": "LocalWorkspace", "working_dir": "/projects"},
    "agent_profile_id": "8012c775-52ea-49e2-95cd-801e01ab60c2",
    "initial_message": {
        "content": [{"text": "Run the terminal command printf 'route1-preflight-ok\\n' and report the output. Do not modify files."}],
        "run": True,
    },
}
request = urllib.request.Request(
    "http://127.0.0.1:8000/api/conversations",
    data=json.dumps(body).encode(),
    headers={"Content-Type": "application/json", "X-Session-API-Key": key},
    method="POST",
)
try:
    with urllib.request.urlopen(request, timeout=30) as response:
        result = json.load(response)
        print("Conversation created:", result.get("id", conversation_id))
except urllib.error.HTTPError as error:
    print("Canvas request failed with HTTP", error.code)
    print(error.read().decode()[:2000])
    raise SystemExit(1)
