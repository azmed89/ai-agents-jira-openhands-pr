# OpenHands service

`compose.yml` defines only Agent Canvas. The root [`compose.yml`](../compose.yml) includes this service and the n8n service so they share the `n8n` Compose network. No custom Dockerfile is needed; both services use their upstream images.

## First-time local setup

From PowerShell in this repository:

```powershell
.\openhands\Start-Stack.ps1
```

If the root `.env` does not exist, the script asks for the GitHub repository and a masked fine-grained token with **Contents** and **Pull requests** write access to that repository. It stores `GITHUB_REPOSITORY` and `GH_TOKEN` in an ignored root `.env` file and restricts its Windows ACL to the current user, SYSTEM, and Administrators. It never prints the token. Keep this file private; Docker also stores environment values in the container configuration.

The default repository is `azmed89/ai-agents-jira-openhands-pr`. To change repositories later, edit `GITHUB_REPOSITORY` and replace `GH_TOKEN` in the root `.env` with a fine-grained token scoped to the new repository, then run `docker compose up -d` from the repository root. The same repository setting controls the OpenHands clone prompt and GitHub PR reporter filter.

The bootstrap ensures the existing named volumes exist and stops the old standalone Canvas container only when it finds the expected `openhands-step1` label. It does not delete either volume. OpenHands reuses `route1-openhands-data` and mounts this folder's ignored `projects/` directory at `/projects`.

## Normal start and stop

After first-time setup:

```powershell
docker compose up -d
docker compose ps
```

Open n8n at <http://localhost:5678/> and Agent Canvas at <http://localhost:8000/canvas/>. n8n reaches Canvas at `http://route1-agent-canvas:8000`.

Stop the containers while keeping settings:

```powershell
docker compose down
```

Do not add `--volumes` unless you intend to delete both services' persisted data.

## Deployment portability

The root Compose file includes separate service files, preserves named data volumes, and binds the web UIs to localhost by default. The same service layout can be used on a VPS with Docker Compose v2.20 or newer. Before exposing either UI externally, configure a reverse proxy, TLS, authentication, firewall rules, protected secrets, and persistent volume backups for that host. This repository does not provision a VPS or public ingress.
