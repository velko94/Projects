# 🌱 Ravna Smart Irrigation — Control Plane & Cloud/Edge Architecture

A dual-mode IoT control plane and web dashboard for managing agricultural irrigation zones. Supports **Edge/Local deployments** (FastAPI + PostgreSQL + Nginx in Docker, automated via Ansible) and **Serverless Cloud production** (AWS Lambda via Mangum + DynamoDB + HTTP API Gateway v2), backed by a Vanilla JS control panel.

- **Live Production App:** `https://irrigation.velkorizov.com`
- **Portfolio / Showcase (`vizitka`, separate deliverable):** `velkorizov.com` / `www.velkorizov.com`
- **Scope & Hardware Boundary:** This repository implements the cloud/edge **control plane** and REST API (`toggle` updates zone state in DB; full soil-humidity evaluation/persistence in `telemetry` and physical relay/hardware drivers are yet to be implemented and tracked in [`Roadmap.md`](Roadmap.md)).

> **Engineering Highlights:** Dual DB repositories (`postgres` / `dynamo`) behind one factory · IDOR ownership isolation (`BUG-001`) · Fail-fast secrets & `gitleaks` checks · Automated Lambda packaging on `terraform apply` 
>  GitHub Actions workflows (Python, YAML, SQL, JS/CSS/HTML, Bash, Terraform)· 60-minute over-watering watchdog.

---

## 🖼️ Panel Preview

- **Guest view:** Shows sample zones (*Tomatoes and Pepper*, *Cucumbers and Squash*, *Strawberries*) before authentication.
- **Authenticated view:** Shows user-owned zones (e.g., `Trees1`), rename action, `Turn On` / `Delete Zone`, and last watering metadata.

![Ravna Smart Irrigation Panel — Guest View](docs/panel-guest.png)
![Ravna Smart Irrigation Panel — Authenticated View](docs/panel-auth.png)

## 🧭 How to Use

1. Open the dashboard (`https://irrigation.velkorizov.com` in cloud `PROD` or `http://localhost:8080` in local Docker).
2. Register or log in to switch from sample cards to your own zones.
3. Use **+ Add Zone**, the rename button, **Turn On** / **Off**, and **Delete Zone**; check **Last watered** and **Last watering duration** after runs.
---

## 🏗️ Architecture & Repository Layout

```text
.
├── .github/workflows/        # CI_terraform.yml, Irrigation_CI.yml, terraform.yml, Universal_CI.yml
├── docs/                     # Documentation screenshots (panel-auth.png, panel-guest.png)
├── backend/                  # Config, fail-fast secrets, bcrypt/JWT auth, Dockerfile (with watchdog cron)
├── database/                 # Repository interfaces, factory (postgres vs dynamo), SQLAlchemy & Boto3 repos
├── routers/                  # FastAPI routers: auth, zones/telemetry/watchdog, health
├── frontend/                 # Vanilla JS SPA (app.js, config.js, index.html, style.css), Nginx & Dockerfile
├── infra/
│   ├── ansible_docker/       # Playbooks (irrigation.yml, irrigation_local.yml), inventory & env.j2
│   ├── aws_deploy/           # Build output / Lambda zip artifacts (ignored in git)
│   ├── docker-compose.yaml   # Local/Edge stack (Nginx FE + FastAPI BE + PostgreSQL 15)
│   └── terraform_aws/        # AWS infra (DynamoDB, Lambda, IAM, API Gateway v2, S3, import script)
├── tests/                    # Pytest suite (API smoke, JWT/auth, zone CRUD & IDOR isolation tests)
├── main.py                   # FastAPI + Mangum entrypoint, CORS, SlowAPI rate limiter, lifespan DB init
├── watchdog.py               # Over-watering protection (>60 min shutoff) + optional ntfy / AWS SNS alerts
├── build_lambda.sh           # Packages manylinux2014_x86_64 Python 3.11 Lambda zip archive
├── BUGS.md                   # Tracked bugs, resolved security fixes, and engineering notes
└── Roadmap.md                # Completed phases, deferred scope, and hardware/WAN roadmap
```

---

## ⚙️ Core Modules & Features

### 1. Backend & Security (`backend/`, `main.py`)
- **Fail-Fast Secret Validation (`backend/config.py`, `backend/security.py`):** Enforces `IRRIGATION_API_KEY` on startup and `JWT_SECRET` at runtime (no insecure default fallbacks).
- **Authentication & Authorization (`backend/users.py`, `backend/security.py`):**
  - Passwords hashed with `bcrypt` (stored as hex-encoded strings).
  - Short-lived HS256 `Bearer` JWT tokens for user sessions.
  - `X-API-KEY` header validation for telemetry ingestion and manual watchdog triggers.
- **Middleware & Runtime (`main.py`):** Detects AWS Lambda via `AWS_LAMBDA_FUNCTION_NAME`, configures `Mangum` (`/PROD` base path), `CORSMiddleware`, `SlowAPI` rate limiting, and structured `422` validation responses.

### 2. Database Layer (`database/`)
- **Repository Pattern (`base.py`, `factory.py`):** Automatically selects `dynamo` in AWS Lambda or `postgres` locally (overridable via `DB_TYPE`).
- **PostgreSQL (`connection.py`, `postgres_repo.py`):** SQLAlchemy models (`User`, `ZoneModel`) with full per-user ownership enforcement.
- **DynamoDB (`dynamo_repo.py`):** Boto3 repositories reading `DYNAMODB_TABLE_USERS` (`users` fallback) and `DYNAMODB_TABLE_ZONES` (`zones` fallback), enforcing owner isolation and global table trimming (`_trim_old_zones`).
- **Domain Constants (`zone_schema.py`):** `MAX_ZONES = 30` (global table cap) and `MAX_ZONES_PER_USER = 20`.

### 3. API Endpoints (`routers/`)
- **Health (`routers/health.py`):** `GET /health` verifies active database connectivity (`SELECT 1` for PostgreSQL or `table.load()` + `scan(Limit=1)` for DynamoDB), returning `200` (`ok`) or `503` (`degraded`).
- **Auth (`routers/auth.py`):** `POST /api/v1/register` & `POST /api/v1/login` are rate-limited (`5/minute`), validating Latin/Cyrillic usernames (`>= 3` chars) and passwords (`>= 8` chars, weak-password blocklist).
- **Zones, Telemetry & Watchdog (`routers/zones.py`):**
  - `GET /api/v1/zones` (`30/minute`), `POST /api/v1/zones` (`5/minute`), `PATCH /api/v1/zones/{zone_id}` (`5/minute`), `POST /api/v1/zones/{zone_id}/toggle` (`5/minute`), `DELETE /api/v1/zones/{zone_id}` (`5/minute`) — JWT-protected routes with strict `owner=current_user` isolation.
  - `POST /api/v1/telemetry/` (`5/minute`) & `POST /api/v1/zones/watchdog` (`10/minute`) — Secured via `X-API-KEY`.

### 4. Frontend (`frontend/`)
- Vanilla JS (`app.js`), HTML `<template>` rendering (`index.html`), and agricultural green/sage dashboard UI (`style.css`).
- Configurable backend endpoint via `config.js` (`window.APP_CONFIG.API_URL`), client-side JWT expiry checks, per-user `localStorage` zone caching, public sample cards when logged out, slow-request indicators, and `401`/`429` handling.
- Served via `nginx:alpine` in Docker (proxying `/api/` and `/health` to `irrigation-backend:8000`) or hosted as static assets in AWS.

---

## ✨ UX & Security Details

- **Live Valve State & Feedback:** Toggling a zone switches between `VALVE CLOSED` (`OFF`) and `VALVE OPEN` (`RUNNING`) with a distinct valve visual, shows a `Signing in, please wait...` indicator on slow/cold requests, surfaces session-expiry notices, and carries the registered username into login.
- **Validation & Ownership Rules:** Enforces per-user unique zone names on create/rename, supports Cyrillic zone names with regex filtering, and applies minimum length/complexity rules for accounts.
- **Password Handling:** Uses one-way `bcrypt` hashes (stored as hex strings) verified on the backend rather than reversible decryption.
- **Duration Formatting:** Formats elapsed runs from seconds/minutes up to multi-day readouts (`Xd Yh Zm Ws`) as a fallback beyond the watchdog limit.
- **Safe Terraform Packaging & Adoption:** `build_lambda.sh` (triggered on `terraform apply`) cleans old artifacts, installs/filters dependencies, builds a fresh zip with logs, and updates Lambda; `import_existing.sh` imports pre-existing AWS resources into Terraform state before applying changes.

For full packaging notes and edge cases, see [`BUGS.md`](BUGS.md) and [`Roadmap.md`](Roadmap.md).

## 🚀 Deployment & Setup

### Option A: Local / Edge Stack via Docker Compose (`infra/docker-compose.yaml`)
1. Create `infra/.env` with your database and security settings:
   ```env
   DB_TYPE=postgres
   POSTGRES_DB=irrigation_db
   POSTGRES_USER=irrigation_user
   POSTGRES_PASSWORD=your_strong_password
   DB_HOST=irrigation-db
   DB_PORT=5432
   JWT_SECRET=your_random_jwt_secret
   IRRIGATION_API_KEY=your_random_api_key
   CORS_ORIGINS=http://localhost:8080
   NTFY_TOPIC=ravna-watchdog-test
   ```
2. Build and start the containers from `infra/`:
   ```bash
   cd infra
   docker compose up -d --build
   ```
   - **Frontend:** `http://localhost:8080` (`irrigation-FE`)
   - **Backend API:** `http://localhost:8001` (`irrigation-BE`, runs `uvicorn` + 5-minute watchdog cron)
   - **Database:** `irrigation-db` (`postgres:15-alpine` with `postgres_data` volume)

### Option B: Automated Edge Provisioning via Ansible (`infra/ansible_docker/`)
Tested on **Fedora / Linux** and **Debian / Ubuntu** (use **WSL2** on Windows). The two playbooks are separate workflows rather than aliases:

1. **Git-synced deployment (`irrigation.yml` — source of truth from GitHub):** Pulls code from the remote repository and branch (configured in the playbook, e.g., `master` into `/opt/irrigation-repo` with Compose under `.../irrigation-api/infra`), renders `.env` from `env.j2`, starts the Docker Compose stack, and configures cron jobs for log retention (every 4h) and the watchdog (every 5m). Any unpushed local edits are ignored until committed and pulled.
   ```bash
   ansible-playbook -i infra/ansible_docker/inventory.ini infra/ansible_docker/irrigation.yml \
     -e "db_password=... irrigation_api_key=... jwt_secret=..."
   ```
2. **Local working-tree deployment (`irrigation_local.yml` — testing local changes):** Stages local/working-copy changes and recreates the containers so you can test backend, frontend, or Compose edits before pushing to `github`.
   ```bash
   ansible-playbook -i infra/ansible_docker/inventory.ini infra/ansible_docker/irrigation_local.yml
   ```

### Option C: AWS Serverless Deployment (`infra/terraform_aws/` & `build_lambda.sh`)
1. Configure `infra/terraform_aws/terraform.tfvars` (based on `terraform.tfvars.example`):
   ```hcl
   aws_region           = "eu-central-1"
   environment          = "prod"
   project_name         = "smart-irrigation"
   frontend_bucket_name = "your-frontend-bucket-name"
   lambda_zip_path      = "../aws_deploy/lambda.zip"
   cors_origins         = ["[https://irrigation.velkorizov.com](https://irrigation.velkorizov.com)"]
   ```
2. Initialize, optionally import existing AWS resources (`import_existing.sh`), and apply:
   ```bash
   cd infra/terraform_aws
   terraform init
   terraform apply
   ```
   - `terraform apply` automatically builds the Lambda package via `null_resource.build_lambda_zip` (`bash ./build_lambda.sh`) and updates `smart-irrigation-api` via AWS CLI; run `bash ./build_lambda.sh` manually only if you want a standalone archive build.
   > **Security note:** Never commit `terraform.tfstate`, `terraform.tfstate.backup`, or `terraform.tfvars` containing live secrets to version control.

---

## 🛡️ Over-Watering Watchdog (`watchdog.py`)

`watchdog.py` scans active (`"on"`) zones and automatically shuts off any zone running longer than `MAX_WATERING_MINUTES` (default: **`60` minutes**), recording `last_watered` and `last_watered_duration`. It runs via a 5-minute cron job in the Docker backend container and can also be triggered on demand via `POST /api/v1/zones/watchdog` (`X-API-KEY`).

- **Alert Hooks (Code-Ready / Not Yet Provisioned):** `watchdog.py` already contains optional notification helpers for `ntfy` (`NTFY_TOPIC`, `NTFY_URL`) and Amazon SNS (`SNS_TOPIC_ARN`, `AWS_REGION`), which remain disabled (`""`) until an SNS topic/IAM policy or `ntfy` endpoint is provisioned in a future iteration.
---

## 🔄 CI/CD Workflows (`.github/workflows/`)

- **`Irrigation_CI.yml`:** Runs `irrigation_acc` (Ruff, `yamllint`, non-blocking `pip-audit`, PostgreSQL 15 service + `pytest -v`) and `irrigation_prod` on `master`/`main` (Node 20 `app.js` syntax check, `zone-card-template` check, `pytest -v`, and FastAPI `TestClient` smoke checks including `422` zone-name validation).
- **`CI_terraform.yml` (`Terraform_Checks`):** Runs `terraform fmt -check -recursive`, `terraform init -backend=false`, `terraform validate`, non-blocking `gitleaks`, and `ansible-lint` on `ACC`, `master`, and `main`.
- **`terraform.yml` (`Terraform CI/CD`):** Auto-formats Terraform on `dev` pushes, validates `infra/terraform_aws` (`terraform_version: 1.9.8`), runs `gitleaks`, and checks Ansible.
- **`Universal_CI.yml` (`Universal_Quality_Gate`):** Broad multi-language lint/autofix gate on `dev` pushes and `ACC` PRs covering YAML (`yamllint`), Python (`ruff`, `pip-audit`), HTML (`htmlhint`), Bash (`shellcheck`), CSS (`stylelint`), JS (`eslint`), SQL (`sqlfluff` for `postgres`), and `gitleaks`.

---

## ⚙️ Configuration, Ignore Rules & Ansible Templates

- **Repository Hygiene (`.gitignore`, `.gitleaksignore`, `.yamllint`):** Ignores Python/IDE/build artifacts (`__pycache__/`, `.venv/`, `.idea/`, `infra/aws_deploy/`, `*.zip`, `requirements_lambda.tmp`), secrets/state (`infra/.env`, `*.tfstate*`, `*.tfvars`, `frontend/config.js`, `infra/ansible_docker/inventory.ini`), and logs (`*.log`); configures `yamllint` (`extends: default`, max line length `140`, `document-start: disable`) and tracks a single known test-fixture exception in `.gitleaksignore`.
- **Ansible Inventory & Env Rendering (`infra/ansible_docker/`):** Uses `inventory_example.ini` as a template for `inventory.ini` (`[edge_nodes]` group, local or SSH VM targets) and renders `env.j2` into the container environment file (`ENVIRONMENT=edge`, `DB_TYPE=postgres`, DB/auth/CORS variables).
- **Terraform Example Config (`terraform.tfvars.example`):** Documents non-secret starter values for `aws_region`, `environment`, `project_name`, `frontend_bucket_name`, `lambda_zip_path`, and `cors_origins`.

---

## 📊 Data Retention, Known Limitations & Backlog

- **Global Zone Cap (`BUG-005` / `_trim_old_zones`):** To keep storage costs minimal in a personal deployment, the database enforces a global cap of `MAX_ZONES` (`30`) records across the table rather than per-user retention.
- **Edge Cron Retention (`BUG-006`):** The 4-hour PostgreSQL cleanup cron targets `irrigation_logs`, which is currently absent in the active schema/volume (non-blocking).
- **Further Hardening & Roadmap:** See [`BUGS.md`](BUGS.md) and [`Roadmap.md`](Roadmap.md) for tracked items including CloudFront + OAC hardening, restricting Postgres host port `5432`, per-zone relay cooldown/idempotency, and outbound WAN hardware control.

---

## 🧪 Testing, Linting & ACC Checks

Most checks already run automatically in GitHub Actions (`.github/workflows/Irrigation_CI.yml` and `Universal_CI.yml`), covering Ruff, `yamllint`, basic frontend/SQL/shell/config linters, a PostgreSQL 15 service, `pytest -v`, and smoke checks for `ACC` and `PROD` PRs/pushes.

For quick local runs without waiting for CI:

```bash
# Run unit and router integration tests (including BUG-001 IDOR isolation tests)
pytest

# Run Ruff linter (configured via ruff.toml)
ruff check .
```
## 📚 Documentation & Roadmap

- **Roadmap:** [`Roadmap.md`](Roadmap.md) — completed phases, deferred telemetry/water-usage math, standalone repo extraction, and the hardware/WAN relay bonus track.
- **Known Issues & Trade-Offs:** [`BUGS.md`](BUGS.md) — fixed bugs (`BUG-001`–`BUG-004`), intentional caps (`BUG-005`), open non-blocking items (`BUG-006`), and review notes.

## 🤝 Contributing

1. Fork the repository and create a branch from `dev` / `ACC` (e.g., `feature/<name>`).
2. Run local checks (`pytest`, `ruff check .`) and keep changes scoped to the control plane.
3. Open a pull request so the CI gates (`Irrigation_CI.yml`, `Terraform_Checks`, `Universal_CI.yml`) run before merging to `master`/`main`.

## 👤 Author

- **Velko Rizov** — `vrizov5@gmail.com` · `https://velkorizov.com`

## 📄 License

Portfolio / personal engineering showcase. Add a `LICENSE` file to the repository root if you intend to grant formal open-source reuse terms.