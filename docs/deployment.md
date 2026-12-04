# Deployment

Production runs as a single container (built site + API + MCP on one port), deployed by Portainer from the `main` branch.

| File | Role |
|---|---|
| [`Dockerfile`](../Dockerfile) | Multi-stage image: `npm run build` (data check, typecheck, site bundle), then a runtime with production dependencies only, running as `node` |
| [`compose.yaml`](../compose.yaml) | The stack Portainer deploys: build, port, environment, hardening, log rotation |
| [`.dockerignore`](../.dockerignore) | Keeps `node_modules`, `dist`, `.git`, docs and local secrets out of the build context |

## GitOps flow

1. A PR `dev` → `main` is merged, then tagged (`v0.1.0`, …).
2. Portainer notices the new commit on `main` (polling or webhook), builds the image from `compose.yaml` and recreates the container.
3. The container reports healthy once `GET /api/health` answers.

CI builds the image on every PR, so a broken `Dockerfile` never reaches `main`.

## Portainer stack

*Stacks → Add stack → Repository*:

| Field | Value |
|---|---|
| Repository URL | `https://github.com/LePetit45/NDI-2026` |
| Repository reference | `refs/heads/main` |
| Compose path | `compose.yaml` |
| GitOps updates | On, polling (e.g. every 5 min) or webhook |

Set the environment variables of the stack in Portainer, never in the repo. All are optional:

| Variable | Default in `compose.yaml` | Role |
|---|---|---|
| `HOST_PORT` | `3000` | Port published on the host |
| `PUBLIC_URL` | | Public URL, shown in logs |
| `TRUST_PROXY` | `1` | Reverse proxies in front of the container; `0` if the port is exposed directly |

The other server variables (limits, rate limits) are listed in [`server.md`](server.md#configuration) and can be overridden the same way.

## Reverse proxy

The proxy in front of the container must:

- forward `X-Forwarded-For` (rate limits and visit limits are per IP);
- not buffer `/api/visits/:code/events` (Server-Sent Events). The server sends `X-Accel-Buffering: no` and a keepalive every 25 s; keep the proxy read timeout above that.

## Constraints

- **One replica only.** Visits live in memory: a second replica would not share them, and every redeploy ends the live visits (the site then creates a new one).
- The container filesystem is read-only; the server writes nothing to disk.

## Locally

```bash
docker compose up --build    # http://localhost:3000
HOST_PORT=3099 docker compose up --build   # if port 3000 is taken
docker compose down
```
