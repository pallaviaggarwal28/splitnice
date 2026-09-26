# Deployment files

Unit files for the Podman Quadlet deployment. **The step-by-step runbook is in the
[root README](../README.md#deployment)** — these are the files it tells you to copy.

## What is here

| File | Purpose |
|---|---|
| `quadlet/splitnice.network` | Internal network the containers share |
| `quadlet/splitnice-db.volume` | Named volume for the Postgres data directory |
| `quadlet/splitnice-db.container` | PostgreSQL 18, health-gated with `Notify=healthy` |
| `quadlet/splitnice-migrate.container` | Oneshot `alembic upgrade head`, must exit 0 |
| `quadlet/splitnice-backend.container` | FastAPI, no published port |
| `quadlet/splitnice-frontend.container` | Next.js, published on loopback only |
| `quadlet/splitnice-tunnel.container` | Cloudflare Tunnel — the only ingress |
| `systemd/splitnice-backup.service` | Nightly `pg_dump`, 30-day retention |
| `systemd/splitnice-backup.timer` | Schedule for the above |

## Installing

```bash
cp ~/splitnice/deploy/quadlet/* ~/.config/containers/systemd/
cp ~/splitnice/deploy/systemd/* ~/.config/systemd/user/
systemctl --user daemon-reload
```

Copied rather than symlinked, so a later `git pull` cannot change a running unit before
you are ready for it.

**No edits needed.** `AUTH_URL` in `splitnice-frontend.container` is set to the real
public hostname, `https://splitnice.se`.

## Before starting anything

```bash
/usr/libexec/podman/quadlet -dryrun -user
```

Parses the files and prints the systemd units they generate, creating nothing. A
`converting ...: unsupported key` line means that unit was **skipped entirely** — the
container will not exist, and `systemctl start` gives no other warning.

## Notes on editing these files

- Quadlet files are never `systemctl enable`d. They are generated units, so enabling them
  fails; start-on-boot comes from the `[Install]` section inside each file.
- Health commands need **single** quotes around any inner shell argument. systemd consumes
  double quotes while parsing the unit, silently truncating the command — the check then
  fails forever and the unit never leaves `activating`.
- Secrets are referenced by name only. Nothing sensitive belongs in these files; create
  them on the VPS with `podman secret create`.
