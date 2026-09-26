# Splitnice - Expense Sharing Application

**Backend:** Python FastAPI | **Frontend:** Next.js | **Database:** PostgreSQL

---

## Quick Start (Local Development)

### Prerequisites
- PostgreSQL 18 (on macOS: `brew install postgresql@18`)
- Python 3.14+
- Node.js / pnpm

### Backend Setup (First Time)

1. **Start PostgreSQL:**
   ```bash
   brew services start postgresql@18
   ```

2. **Setup Backend Environment:**
   ```bash
   cd backend
   cp .env.example .env
   ```

3. **Configure `.env` file** (fill these in):
   ```bash
   POSTGRES_HOST=localhost
   POSTGRES_USER=splitnice
   POSTGRES_PASSWORD=YourSecurePassword123
   POSTGRES_DB=splitnice_db
   POSTGRES_PORT=5432

   # Generate with: openssl rand -hex 32
   # Paste the result - a .env file does not evaluate shell commands.
   JWT_ACCESS_SECRET_KEY=

   # Optional: create a superuser on startup so you can exercise the API
   # without registering through the UI first. Ignored in production.
   SEED_ADMIN=true
   ADMIN_USERNAME=Admin
   ADMIN_EMAIL=admin@splitnice.com
   ADMIN_PASSWORD=AdminPassword123

   # Optional: For local DB setup script. Leave the password empty when using a
   # Homebrew install, whose default pg_hba.conf trusts local connections.
   POSTGRES_SUPERUSER_NAME=postgres
   POSTGRES_SUPERUSER_PASSWORD=
   ```

   `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` and `JWT_ACCESS_SECRET_KEY`
   are required and validated at startup — leaving one blank stops the server
   immediately with a named error rather than failing later on the first login.

4. **Create Database & User & Run Migrations:**
   ```bash
   pipenv install
   pipenv shell
   python -m app.database.set_up_local_db
   ```

   **If this fails with `role "postgres" does not exist`:** Homebrew's `initdb`
   names the bootstrap superuser after your macOS account, so a fresh cluster has
   no `postgres` role. (Any error about GSSAPI on the line above is unrelated
   noise — it is libpq trying Kerberos before falling back.) Create the role once:
   ```bash
   psql -d postgres -c "CREATE ROLE postgres WITH LOGIN SUPERUSER CREATEDB CREATEROLE;"
   ```
   No password is needed: Homebrew ships a `pg_hba.conf` that trusts local
   connections. Prefer this over pointing `POSTGRES_SUPERUSER_NAME` at your own
   account, which would put a personal username in a checked-in-adjacent file.

   **Alternative:** Connect manually as postgres superuser and run:
   ```sql
   CREATE USER splitnice WITH ENCRYPTED PASSWORD 'YourSecurePassword123';
   CREATE DATABASE splitnice_db WITH OWNER splitnice;
   GRANT ALL PRIVILEGES ON DATABASE splitnice_db TO splitnice;
   ```
   
   Migrations are managed via **Alembic** and run automatically on server startup.

5. **Start Backend Server:**
   ```bash
   pipenv run server
   ```
   
   ✓ Server starts at: http://localhost:8000/api/docs (Swagger UI)
   ✓ Migrations run automatically during startup **in development only** — in
     production they run in a dedicated oneshot unit before the API container
     starts. See [Deployment](#deployment).

### Frontend Setup

1. **Setup Frontend:**
   ```bash
   cd frontend
   cp .env.example .env.local
   ```

2. **Configure `.env.local`:**
   ```bash
   BACKEND_API_BASE_URL=http://localhost:8000
   ```

3. **Start Frontend:**
   ```bash
   pnpm install
   pnpm run dev
   ```
   
   ✓ Frontend runs at: http://localhost:3000

---

## Database Management

### Migrations

Splitnice uses **Alembic** for database schema versioning. In development they run
automatically when the server starts; in production a dedicated oneshot unit applies
them before the API container starts.

**After making changes to models in `app/database/db_config.py`:**

```bash
cd backend
pipenv shell
alembic revision --autogenerate -m "Description of change"
```

Then either:
- **Restart the server:** `pipenv run server` (applies them automatically in development)
- **Or apply manually:** `alembic upgrade head`

### View Database Structure
```bash
psql -U splitnice -d splitnice_db -h localhost

# Useful psql commands:
\dt                    # List all tables
SELECT * FROM users;   # Query users
SELECT * FROM expenses; # Query expenses
\q                     # Quit
```

### Reset Database (Development Only)

```bash
cd backend
pipenv shell

# Downgrade all migrations
alembic downgrade base

# Or manually drop and recreate
psql -U postgres
DROP DATABASE splitnice_db;
DROP USER splitnice;
\q

# Then run setup again
python -m app.database.set_up_local_db
```

---

## Project Structure

### Database Entities
- **User** - Id, Name, Email, Password, is_superuser, created_date, updated_date
- **Expense** - Id, Description, Amount, Paid By, Strategy, Amount per Participant, created_by, updated_by, created_date, updated_date
- **BalanceSheet** - User Balance per Participant, created_by, updated_by, created_date, updated_date

### Directories
- `backend/` - FastAPI application
  - `app/api.py` - Main API routes
  - `app/database/` - Database config and queries
  - `app/model/` - Pydantic models
  - `app/service/` - Business logic
- `frontend/` - Next.js application
  - `app/` - Routes and pages
  - `app/ui/` - UI components
  - `app/lib/` - Utilities and API calls

---

## API Documentation

Once backend is running, visit:
- **Swagger UI:** http://localhost:8000/api/docs

Disabled entirely when `ENVIRONMENT=production`, so a deployed instance does not
publish a browsable inventory of every route and model to anonymous callers.

---

## Environment Files Reference

**Backend (.env)** — see `backend/.env.example` for the annotated list.
- `POSTGRES_*` — database connection; user, password and database name are required
- `JWT_ACCESS_SECRET_KEY` — token signing key, required, min 32 chars (`openssl rand -hex 32`)
- `ENVIRONMENT` — `development` or `production`; gates docs, autoreload and auto-migration
- `SEED_ADMIN` + `ADMIN_*` — development-only superuser seeding, ignored in production
- `POSTGRES_SUPERUSER_*` — for the local database setup script only

All of these are read once through `app/config.py` and validated at startup, so a
missing or malformed value fails immediately with a named error. In deployment they
arrive as real environment variables and Podman secrets; no `.env` file is present
in the image.

**Frontend (.env.local):**
- `BACKEND_API_BASE_URL` - Backend API endpoint (e.g., `http://localhost:8000`)

---

## Deployment

Deployed to a self-hosted Ubuntu VPS using **Podman Quadlet** — container definitions
written as systemd units, so the containers get dependency ordering, restart policies,
journald logging and start-on-boot from systemd itself.

### Architecture

```
                        Internet
                           │
                  Cloudflare edge (TLS)
                           │  outbound-only tunnel — no inbound ports
                   ┌───────┴────────┐
                   │  cloudflared   │
                   └───────┬────────┘
                           │ 127.0.0.1:3000
                   ┌───────┴────────┐
                   │    frontend    │  Next.js (standalone)
                   └───────┬────────┘
                           │  podman network "splitnice"
                   ┌───────┴────────┐
                   │    backend     │  FastAPI — no published port
                   └───────┬────────┘
                           │
                   ┌───────┴────────┐
                   │   postgres     │  named volume, no published port
                   └────────────────┘
```

Only the frontend binds a host port, and only on loopback. The backend and database are
reachable solely over the internal podman network, which enforces at the network layer
the same boundary the application already assumes: the browser talks to Next.js, and only
Next.js talks to the API.

### Startup order

```
splitnice-network.service
        ↓
splitnice-db.service          (waits until pg_isready succeeds, via Notify=healthy)
        ↓
splitnice-migrate.service     (oneshot: alembic upgrade head, must exit 0)
        ↓
splitnice-backend.service
        ↓
splitnice-frontend.service
```

Migrations run in a **separate oneshot unit**, not on application start. This is the
Quadlet equivalent of a Kubernetes init container, and it matters for three reasons:
Alembic has no locking, so two web workers running `upgrade head` concurrently will
deadlock on the same DDL; a failed migration produces one readable error instead of a
restart loop; and migrations can be run or rolled back without starting the app.

---

### 1. Prerequisites on the VPS

`Notify=healthy` requires **Podman 5.0+**. Ubuntu 26.04 ships 5.7, which is fine; Ubuntu
24.04 ships 4.9, which is not — on that release the health gate is silently ignored and
migrations race the database on every cold boot.

```bash
sudo apt update && sudo apt install -y podman
podman --version
```

Verify the version before continuing — most of the ordering guarantees below depend on it.

Create an unprivileged user to own the containers (do not run these as root):

```bash
sudo adduser --disabled-password --gecos "" splitnice
sudo loginctl enable-linger splitnice
```

`enable-linger` is required. Without it, user services stop the moment you close your SSH
session, and never start at boot.

Confirm the subuid/subgid ranges exist — rootless containers cannot start without them:

```bash
grep splitnice /etc/subuid /etc/subgid
```

If empty: `sudo usermod --add-subuids 100000-165535 --add-subgids 100000-165535 splitnice`

From here on, work as that user: `sudo -iu splitnice`

### 2. Secrets

Secrets are held by Podman, not in environment files. They are mounted into the container
at `/run/secrets` or injected as env vars at start, and never appear in the image, in
`podman inspect`, or in the repository.

```bash
# Generated, not chosen
printf '%s' "$(openssl rand -base64 32)" | podman secret create splitnice-db-password -
printf '%s' "$(openssl rand -hex 32)"    | podman secret create splitnice-jwt-secret  -
printf '%s' "$(openssl rand -base64 32)" | podman secret create splitnice-auth-secret -
podman secret list
```

> **Do not use a here-string.** `podman secret create -` rejects `<<<` with "data must be
> passed into stdin", and `<<<` appends a trailing newline that becomes part of the secret.

> **Quoting:** do not wrap secret values in quotes. Next.js strips surrounding quotes when
> reading `.env` files, but Podman and systemd do **not** — a quoted value arrives with the
> quotes still attached and authentication fails in a way that is tedious to diagnose.

### 3. Build the images

Images are built on the VPS and stay there. There is no registry, so no push, no pull, no
credentials and no egress.

The repository is private, so the VPS needs its own read-only credential. Use a **deploy
key** rather than a personal access token — it is scoped to this one repository, cannot
push, and needs no expiry management. Generate it *on the VPS*, as the `splitnice` user,
so the private key never leaves the machine:

```bash
ssh-keygen -t ed25519 -C "splitnice-vps" -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Add that public key at **Settings → Deploy keys → Add deploy key** on the repository
(`github.com/pallaviaggarwal28/splitnice/settings/keys`), leaving *Allow write access*
unchecked. Deploy keys are per-repository; the account-wide **SSH and GPG keys** page is
the wrong place, as a key there can push to every repository you own.

```bash
ssh -T git@github.com    # expect a success message, then answer yes to the host key
git clone git@github.com:pallaviaggarwal28/splitnice.git ~/splitnice
cd ~/splitnice

podman build -t localhost/splitnice-backend:latest  ./backend
podman build -t localhost/splitnice-frontend:latest ./frontend
```

The frontend image relies on `output: 'standalone'` in `next.config.ts`, which emits a
self-contained server bundle with only the production dependencies it actually reaches.

The frontend build is the memory-hungry step: the running stack uses roughly 600 MB and
`next build` peaks around 1.5–2 GB. At 2 GB of RAM or less it is killed by the OOM killer,
so add swap first — not needed at 4 GB or above:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab   # survives reboot
```

### 4. Quadlet unit files

> The ready-to-use files are version controlled in **[`deploy/`](deploy/)** — copy them to
> the VPS rather than retyping the listings below, which exist to explain the reasoning.

All units live in `~/.config/containers/systemd/`:

```bash
mkdir -p ~/.config/containers/systemd
cp ~/splitnice/deploy/quadlet/* ~/.config/containers/systemd/
```

Quadlet files are **not** enabled with `systemctl enable` — they are generated units, so
enabling them fails. Start-on-boot comes from the `[Install]` section inside each file.

Check them before starting anything. This parses the files and prints the systemd units
they generate, without creating a container:

```bash
/usr/libexec/podman/quadlet -dryrun -user
```

A `converting ...: unsupported key` line means that unit was **skipped entirely** — the
container will simply not exist, with no other warning.

**Nothing in these files needs editing.** `AUTH_URL` is already set to
`https://splitnice.se`; change it only if the public hostname ever changes, and mirror the
change in `deploy/quadlet/splitnice-frontend.container` so the repo does not drift.

**`splitnice.network`**

```ini
[Network]
NetworkName=splitnice
```

**`splitnice-db.volume`**

```ini
[Volume]
VolumeName=splitnice-db-data
```

**`splitnice-db.container`**

```ini
[Unit]
Description=Splitnice PostgreSQL
Requires=splitnice-network.service
After=splitnice-network.service

[Container]
ContainerName=splitnice-db
Image=docker.io/library/postgres:18-alpine
Network=splitnice.network
Volume=splitnice-db.volume:/var/lib/postgresql

Environment=POSTGRES_USER=splitnice
Environment=POSTGRES_DB=splitnice_db
Environment=POSTGRES_INITDB_ARGS=--data-checksums
Secret=splitnice-db-password,type=env,target=POSTGRES_PASSWORD

HealthCmd=pg_isready -U splitnice -d splitnice_db
HealthInterval=10s
HealthRetries=5
HealthStartPeriod=30s
HealthTimeout=5s
Notify=healthy

[Service]
Restart=always
TimeoutStartSec=300

[Install]
WantedBy=default.target
```

Pin the major version. `postgres:latest` will eventually cross a major boundary, and
Postgres refuses to start against a data directory written by a previous major — a silent
base-image update becomes an outage. `--data-checksums` can only be set at initdb time, so
it must be right on first boot.

`Notify=healthy` is the important line. `After=` alone waits only for the *container* to
start, not for Postgres to accept connections — and the Postgres entrypoint briefly runs a
temporary server during first-time initialisation. Without this, migrations race the
database on every cold boot.

**`splitnice-migrate.container`**

```ini
[Unit]
Description=Splitnice database migrations
Requires=splitnice-db.service
After=splitnice-db.service

[Container]
ContainerName=splitnice-migrate
Image=localhost/splitnice-backend:latest
Pull=never
Network=splitnice.network
Exec=alembic upgrade head

Environment=ENVIRONMENT=production
Environment=POSTGRES_USER=splitnice
Environment=POSTGRES_DB=splitnice_db
Environment=POSTGRES_HOST=splitnice-db
Environment=CORS_ALLOW_ORIGINS=[]
Secret=splitnice-db-password,type=env,target=POSTGRES_PASSWORD
Secret=splitnice-jwt-secret,type=env,target=JWT_ACCESS_SECRET_KEY

[Service]
Type=oneshot
RemainAfterExit=yes

[Install]
WantedBy=default.target
```

Same image as the backend, so the migration files can never drift from the code that
expects them. The JWT secret is supplied even though migrations never sign a token:
`alembic/env.py` imports the application settings to obtain the database URL, and those
settings validate every required value at import time.

**`splitnice-backend.container`**

```ini
[Unit]
Description=Splitnice API
Requires=splitnice-migrate.service
After=splitnice-migrate.service

[Container]
ContainerName=splitnice-backend
Image=localhost/splitnice-backend:latest
Pull=never
Network=splitnice.network

Environment=ENVIRONMENT=production
Environment=POSTGRES_USER=splitnice
Environment=POSTGRES_DB=splitnice_db
Environment=POSTGRES_HOST=splitnice-db
Environment=ENCRYPTION_ALGORITHM=HS256
Environment=ACCESS_TOKEN_EXPIRE_MINUTES=30
Environment=CORS_ALLOW_ORIGINS=[]
Secret=splitnice-db-password,type=env,target=POSTGRES_PASSWORD
Secret=splitnice-jwt-secret,type=env,target=JWT_ACCESS_SECRET_KEY

HealthCmd=python -c 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:8000/")'
HealthInterval=30s
HealthRetries=3
HealthStartPeriod=20s
HealthTimeout=5s
Notify=healthy

[Service]
Restart=always
TimeoutStartSec=120

[Install]
WantedBy=default.target
```

Note there is no `PublishPort`. The API is reachable only from other containers on the
`splitnice` network, by container name. `ENVIRONMENT=production` disables the interactive
docs and the OpenAPI schema, so a deployed instance does not publish a browsable map of
every endpoint to anonymous callers.

`CORS_ALLOW_ORIGINS=[]` is set explicitly. Left unset it falls back to the development
default of `localhost:3000` origins, which installs CORS middleware that nothing in this
topology needs — the browser never calls this API directly.

The health command uses the interpreter, there being no curl or wget in the image. The
**single quotes are load-bearing**: systemd consumes double quotes when parsing the unit,
which truncates the command, and the check then fails forever — leaving the backend
permanently `activating` and the frontend never starting.

**`splitnice-frontend.container`**

```ini
[Unit]
Description=Splitnice web
Requires=splitnice-backend.service
After=splitnice-backend.service

[Container]
ContainerName=splitnice-frontend
Image=localhost/splitnice-frontend:latest
Pull=never
Network=splitnice.network
PublishPort=127.0.0.1:3000:3000

Environment=NODE_ENV=production
Environment=BACKEND_API_BASE_URL=http://splitnice-backend:8000
Environment=AUTH_URL=https://splitnice.se
Environment=AUTH_TRUST_HOST=true
Secret=splitnice-auth-secret,type=env,target=AUTH_SECRET

HealthCmd=wget -q -O /dev/null http://127.0.0.1:3000/login
HealthInterval=30s
HealthRetries=3
HealthStartPeriod=20s
HealthTimeout=5s
Notify=healthy

[Service]
Restart=always
TimeoutStartSec=120

[Install]
WantedBy=default.target
```

`PublishPort=127.0.0.1:3000:3000` binds loopback only, so the port is unreachable from the
LAN or the internet even if the firewall is misconfigured. `AUTH_TRUST_HOST=true` is needed
because Auth.js sits behind the tunnel's proxy headers. The health check gates the tunnel,
so it cannot serve 502s at the public hostname while Next is still booting.

### 5. Start it

```bash
systemctl --user daemon-reload
systemctl --user start splitnice-frontend

# Dependencies pull in the whole chain; confirm order and health
systemctl --user list-units 'splitnice-*'
journalctl --user -u splitnice-migrate --no-pager
```

Starting only the frontend is enough — `Requires=`/`After=` start the database,
migrations and backend in order.

`splitnice-migrate` should read `active (exited)`: it is a oneshot that must exit 0 before
the API starts. Confirm the app is serving on loopback before exposing it publicly:

```bash
curl -I http://127.0.0.1:3000/login
```

### 6. Public access — Cloudflare Tunnel

The tunnel dials *out* to Cloudflare, so no router port forwarding is needed, the home IP
is never published in DNS, and CGNAT or a dynamic IP stop mattering. TLS terminates at the
Cloudflare edge.

**First, delegate the domain to Cloudflare.** `splitnice.se` is registered at Hostup, but
the tunnel can only create its DNS record if Cloudflare is authoritative for the zone. The
registration stays with Hostup — only the nameservers move, and Cloudflare's plan for this
is free.

1. Cloudflare dashboard → **Add a site** → `splitnice.se` → Free plan.
2. Copy the two assigned nameservers (e.g. `xxx.ns.cloudflare.com`).
3. Hostup control panel → the domain's **nameserver** settings → replace Hostup's entries
   with Cloudflare's two.
4. Wait for Cloudflare to report the zone **Active**. `.se` delegations usually publish
   within an hour; the dashboard emails you. Verify with
   `dig +short NS splitnice.se` — it must return the Cloudflare pair, not Hostup's.

Do not continue until the zone is Active, or step 2 below silently creates a record in a
zone nobody is answering for.

**Then create the tunnel.** Zero Trust dashboard → **Networks → Tunnels → Create a
tunnel** → type **Cloudflared** → name it `splitnice`. On the *Route traffic* tab add a
public hostname:

| Field | Value |
|---|---|
| Subdomain | *(leave empty for the apex, or `app`)* |
| Domain | `splitnice.se` |
| Type | `HTTP` |
| URL | `splitnice-frontend:3000` |

The URL is the **container name on the podman network**, not `localhost` — cloudflared
runs in its own container and its `localhost` is not the frontend's. Leave the type as
`HTTP`: the hop from cloudflared to Next.js is inside the host, and TLS already terminated
at the edge.

Cloudflare writes the proxied `CNAME` for you; you do not create a DNS record by hand, and
the VPS IP address never appears in DNS.

Copy the token the dashboard shows on the *Install and run* screen — it is the long string
after `--token`, not the whole command — and store it:

```bash
printf '%s' "PASTE_TOKEN_HERE" | podman secret create splitnice-tunnel-token -
```

> If the hostname you chose is **not** the apex `splitnice.se`, update `AUTH_URL` in
> `splitnice-frontend.container` to match exactly. A mismatch between `AUTH_URL` and the
> address in the browser bar makes Auth.js issue callbacks to the wrong origin, and login
> fails with no useful error.

**`splitnice-tunnel.container`**

```ini
[Unit]
Description=Cloudflare Tunnel
Requires=splitnice-frontend.service
After=splitnice-frontend.service

[Container]
ContainerName=splitnice-tunnel
Image=docker.io/cloudflare/cloudflared:latest
Network=splitnice.network
Exec=tunnel --no-autoupdate run
Secret=splitnice-tunnel-token,type=env,target=TUNNEL_TOKEN

[Service]
Restart=always

[Install]
WantedBy=default.target
```

No reverse proxy is needed. The tunnel is the ingress, and Next.js serves HTTP directly —
adding nginx or Caddy in front would be an extra hop and an extra config file for no gain
at a single replica.

### 7. Backups

A volume is not a backup. One disk, one machine — a failure loses everything unless the
dump leaves the box.

**`~/.config/systemd/user/splitnice-backup.service`**

```ini
[Unit]
Description=Splitnice database backup

[Service]
Type=oneshot
ExecStart=/bin/bash -euo pipefail -c 'podman exec splitnice-db pg_dump -U splitnice -d splitnice_db --format=custom | gzip > %h/backups/splitnice-$(date +%%Y%%m%%d-%%H%%M).dump.gz'
ExecStartPost=/usr/bin/find %h/backups -name '*.dump.gz' -mtime +30 -delete
```

`pipefail` is load-bearing. Bash otherwise reports the exit status of `gzip`, which
succeeds even when `pg_dump` failed — the unit would look healthy while writing a
truncated dump, and `ExecStartPost` would then prune the last good backups in its
favour. With it, a failed dump fails the unit, and `ExecStartPost` does not run.

**`~/.config/systemd/user/splitnice-backup.timer`**

```ini
[Unit]
Description=Nightly Splitnice backup

[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
mkdir -p ~/backups ~/.config/systemd/user
cp ~/splitnice/deploy/systemd/* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now splitnice-backup.timer
```

`Persistent=true` runs a missed backup after the machine was off. These are ordinary
systemd units rather than Quadlet, so `systemctl enable` is correct here.

Force one now and confirm the file is not empty:

```bash
systemctl --user start splitnice-backup.service
ls -lh ~/backups
```

Sync `~/backups` off-box — Cloudflare R2 and Backblaze B2 both have free tiers far larger
than this dataset. **Test a restore before trusting it** (the dumps are gzipped):

```bash
gunzip -c ~/backups/splitnice-YYYYMMDD-HHMM.dump.gz | \
  podman exec -i splitnice-db pg_restore -U splitnice -d splitnice_db --clean
```

### 8. Redeploying a new version

```bash
cd ~/splitnice && git pull
podman build -t localhost/splitnice-backend:latest  ./backend
podman build -t localhost/splitnice-frontend:latest ./frontend

systemctl --user restart splitnice-migrate
systemctl --user restart splitnice-backend splitnice-frontend
```

`splitnice-migrate` must be restarted explicitly. It is a oneshot with
`RemainAfterExit=yes`, so systemd considers it already satisfied and will never re-run it
on its own — new migrations would silently not be applied.

If a unit file changed, copy it into `~/.config/containers/systemd/` again and run
`systemctl --user daemon-reload` before restarting.

### 9. Automating it (optional)

Install a **self-hosted GitHub Actions runner** on the VPS. It polls outbound, so GitHub
needs no inbound route to the machine, there are no SSH keys in repository secrets, and
self-hosted runners do not consume Actions minutes on private repositories.

The workflow then runs exactly the commands above. Deploy by hand until those steps are
boring, then automate them.

---

### Operations

```bash
# Logs
journalctl --user -u splitnice-backend -f
podman logs splitnice-frontend

# Status of everything
systemctl --user list-units 'splitnice-*'
podman ps --filter name=splitnice

# Restart one service
systemctl --user restart splitnice-backend

# Apply a Quadlet file change
systemctl --user daemon-reload && systemctl --user restart splitnice-backend

# Database shell
podman exec -it splitnice-db psql -U splitnice -d splitnice_db
```

### Troubleshooting

| Symptom | Cause |
|---|---|
| Units vanish after logout / never start at boot | `loginctl enable-linger` not set |
| `systemctl --user enable splitnice-db` fails | Expected — use `[Install]` in the Quadlet file instead |
| Unit not found after adding a file | `systemctl --user daemon-reload` not run |
| Migration cannot reach the database | Podman below 5.0, so `Notify=healthy` is ignored |
| Auth fails with a correct-looking secret | Value stored with surrounding quotes |
| Container will not start, no clear error | Missing subuid/subgid ranges for the user |
| A unit silently does not exist at all | Unsupported key in its `.container` file — check `quadlet -dryrun -user` |
| Backend stuck `activating`, frontend never starts | Health command failing; run `podman healthcheck run splitnice-backend` |
| Secret rejected as "data must be passed into stdin" | `<<<` used instead of piping with `printf` |

Validate unit files without starting anything:

```bash
/usr/libexec/podman/quadlet -dryrun -user
```

## License

MIT
