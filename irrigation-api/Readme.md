# 🌱 Ravna Smart Irrigation — Cloud/Edge Control Plane

A dual-mode IoT control plane and web dashboard for managing agricultural irrigation zones.

Ravna supports two deployment models:

- **Edge / Local:** FastAPI, PostgreSQL and Nginx running with Docker Compose, with Ansible-assisted deployment.
- **AWS Serverless:** FastAPI on AWS Lambda through Mangum, DynamoDB, HTTP API Gateway v2 and an S3-hosted frontend, provisioned with Terraform.

The frontend is a lightweight Vanilla JavaScript application.

![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-4169E1?logo=postgresql&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-Serverless-FF9900)
![Terraform](https://img.shields.io/badge/Terraform-844FBA?logo=terraform&logoColor=white)
![Ansible](https://img.shields.io/badge/Ansible-EE0000?logo=ansible&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

**[Live application](https://irrigation.velkorizov.com)** · **[Portfolio](https://velkorizov.com)** · [Roadmap](Roadmap.md) · [Known issues](BUGS.md)

> **Project scope:** This repository implements the irrigation control plane, web dashboard and REST API. A zone toggle currently changes the zone's logical state in the database; it does **not** operate a physical relay. Physical relay drivers and real soil-sensor telemetry/automation are deferred and documented in [Roadmap.md](Roadmap.md).

**Engineering highlights:** PostgreSQL/DynamoDB repository abstraction · JWT authentication · per-user zone ownership isolation (`BUG-001`) · automated Lambda packaging on `terraform apply` · Ansible Edge deployment · Terraform-managed AWS infrastructure · GitHub Actions quality checks · 60-minute over-watering watchdog.

---

## 🖼️ Panel Preview

| Guest view | Authenticated view |
| :--- | :--- |
| ![Ravna Smart Irrigation Panel — Guest View](docs/panel-guest.png) | ![Ravna Smart Irrigation Panel — Authenticated View](docs/panel-auth.png) |
| Sample zones (*Tomatoes and Pepper*, *Cucumbers and Squash*, *Strawberries*) before login | Signed-in user's zones with rename, toggle (`Turn On` / `Off`), delete and watering history |

## 🧭 How to Use

1. Open the dashboard: `https://irrigation.velkorizov.com` in the cloud environment or `http://localhost:8080` in the local Docker environment.
2. Register or log in to switch from sample cards to your own zones.
3. Add (`+ Add Zone`), rename, toggle or delete zones.
4. Review **Last watered** and **Last watering duration** after a watering run.

---

## 🏗️ Architecture & Repository Layout

### ☁️ AWS Serverless (Production)

```mermaid
flowchart LR
    B([Browser])
    B -->|1. load the app| CF[Cloudflare domain] --> CDN[CloudFront] --> S3[(S3<br/>frontend files)]
    B -->|2. API calls from app.js| GW[HTTP API Gateway v2] --> L[Lambda<br/>FastAPI + Mangum] --> D[(DynamoDB)]
    TF{{Terraform}} -. provisions .-> S3
    TF -. provisions .-> GW
    TF -. provisions .-> L
    TF -. provisions .-> D
```

S3 only serves the static files. The browser runs `app.js`, which calls API Gateway.

### 🐳 Edge / Local (Docker Containers)

```mermaid
flowchart LR
    AN{{Ansible}} -. builds and deploys .-> FE
    B([Browser]) --> FE
    subgraph DC["Docker Compose"]
        FE[Frontend<br/>Nginx] -->|/api, /health| BE[Backend<br/>FastAPI + Uvicorn] --> DB[(PostgreSQL 15)]
    end
```

### Deployment model at a glance

| Area | Edge / Local | AWS Serverless |
| :--- | :--- | :--- |
| API runtime | FastAPI / Uvicorn | FastAPI / Mangum / Lambda |
| Database | PostgreSQL | DynamoDB |
| Frontend | Nginx in Docker | Static assets in S3 |
| Provisioning / deployment | Docker Compose and Ansible | Terraform and `build_lambda.sh` |
| Application source used by deployment | GitHub `master` with `irrigation.yml`; local working tree with `irrigation_local.yml` | Local working tree at the time `terraform apply` runs |

The Ansible Git-synced deployment and the current Terraform deployment intentionally have different source workflows. Terraform does **not** currently fetch the application from GitHub `master`; repository promotion and a dedicated deployment repository remain future workflow improvements.

<details>
<summary><b>Repository layout</b></summary>

```text
.
├── .github/workflows/        # GitHub Actions CI and quality workflows
├── docs/                     # Documentation screenshots (panel-guest.png, panel-auth.png)
├── backend/                  # Configuration, fail-fast secrets, bcrypt/JWT auth and Dockerfile
├── database/                 # Repository interfaces, factory (postgres vs dynamo) and DB implementations
├── routers/                  # FastAPI routers: auth, zones/telemetry/watchdog, health
├── frontend/                 # Vanilla JS application, HTML templates, CSS and Nginx config
├── infra/
│   ├── ansible_docker/       # Edge playbooks, inventory templates and env.j2
│   ├── aws_deploy/           # Generated AWS/Lambda build artifacts (git-ignored)
│   ├── docker-compose.yaml   # Local/Edge stack: frontend, backend and PostgreSQL 15
│   └── terraform_aws/        # AWS infrastructure definitions and import script
├── tests/                    # API, authentication, zone CRUD and IDOR ownership tests
├── main.py                   # FastAPI + Mangum entrypoint, CORS, SlowAPI rate limiting and DB init
├── watchdog.py               # Over-watering protection (>60 min) and optional alert helpers
├── build_lambda.sh           # Packages manylinux2014_x86_64 Python 3.11 Lambda zip archive
├── BUGS.md                   # Resolved bugs, tracked issues and engineering notes
└── Roadmap.md                # Completed phases, deferred scope and future work
```

</details>

---

## ⚙️ Core Modules & Features

### 1. Backend & Security (`backend/`, `main.py`)
- **Configuration and secrets:** `IRRIGATION_API_KEY` is enforced on startup and `JWT_SECRET` at runtime; neither has an insecure default fallback.
- **Authentication:** User passwords are one-way hashed with `bcrypt` and stored as hex-encoded strings; candidates are verified against the stored hash rather than decrypted.
- **Sessions:** Short-lived HS256 `Bearer` JWT tokens are used for authenticated user sessions.
- **API key protection:** `X-API-KEY` header validation protects telemetry ingestion and manual watchdog triggering.
- **Runtime integration:** Detects AWS Lambda via `AWS_LAMBDA_FUNCTION_NAME`, configures Mangum (including the `/PROD` API base path), CORS, SlowAPI rate limiting and structured `422` request-validation responses.

### 2. Database Layer (`database/`)
- **Repository pattern:** `base.py` and `factory.py` select the database implementation (`dynamo` in AWS Lambda and `postgres` locally, overridable via `DB_TYPE`).
- **PostgreSQL:** SQLAlchemy models (`User`, `ZoneModel`) with full per-user ownership enforcement.
- **DynamoDB:** Boto3 repositories reading `DYNAMODB_TABLE_USERS` (fallback: `users`) and `DYNAMODB_TABLE_ZONES` (fallback: `zones`), with owner isolation and global table trimming (`_trim_old_zones`).
- **Zone limits:** `MAX_ZONES = 30` (global table cap) and `MAX_ZONES_PER_USER = 20` (per-user limit).

### 3. REST API (`routers/`)

| Method and path | Auth | Rate limit | Purpose |
| :--- | :--- | :--- | :--- |
| `GET /health` | — | — | Active DB connectivity probe (`200` `ok` / `503` `degraded`) |
| `POST /api/v1/register`, `POST /api/v1/login` | — | 5/min | Account registration & login (minimal auth flow) |
| `GET /api/v1/zones` | JWT | 30/min | List zones owned by `current_user` |
| `POST /api/v1/zones` | JWT | 5/min | Create a new zone (`owner=current_user`) |
| `PATCH /api/v1/zones/{zone_id}` | JWT | 5/min | Rename an owned zone |
| `POST /api/v1/zones/{zone_id}/toggle` | JWT | 5/min | Switch logical zone state (`on` / `off`) |
| `DELETE /api/v1/zones/{zone_id}` | JWT | 5/min | Delete an owned zone |
| `POST /api/v1/telemetry/` | `X-API-KEY` | 5/min | Telemetry endpoint (full humidity evaluation/history deferred) |
| `POST /api/v1/zones/watchdog` | `X-API-KEY` | 10/min | Manual over-watering watchdog trigger |

- **Rate limiting:** SlowAPI caps register and login at 5 requests per minute to slow brute force and abuse (not a full DoS replacement).
- **Ownership isolation:** Zone operations enforce `owner=current_user`, preventing users from accessing or modifying another user's zones (`BUG-001`).
- **Input validation:** Usernames (Latin or Cyrillic) require at least 3 characters; passwords require at least 8 characters and must not match the weak-password blocklist. Zone names are unique per user and support Cyrillic characters.

### 4. Frontend (`frontend/`)
- Vanilla JavaScript (`app.js`), HTML `<template>` rendering (`index.html`), and responsive dashboard UI (`style.css`).
- Configurable backend endpoint via `config.js` (`window.APP_CONFIG.API_URL`), client-side JWT expiry checks, per-user `localStorage` zone caching, public sample cards for logged-out visitors, slow-request indicators, and handling for `401` and `429` responses.
- Served through `nginx:alpine` in Docker (proxying `/api/` and `/health` to `irrigation-backend:8000`) or hosted as static assets in S3 in AWS.

---

## ✨ UX & Operational Behaviour

- 🚿 **Live valve state & feedback:** Each card switches between `VALVE CLOSED` (`OFF`) and `VALVE OPEN` (`RUNNING`) with a distinct valve visual. These are logical application states, not confirmation of physical relay operation.
- ⏳ **Cold starts & auth flow:** Slow or cold requests display a waiting indicator (`Signing in, please wait...`); expired sessions surface a `Session expired. Please log in again.` notice, and registration carries the username into the login form.
- 🔤 **Zone validation:** Zone names are unique per user on create/rename and support Cyrillic characters under strict regex validation.
- ⏱️ **Duration display:** Elapsed watering time is formatted from seconds and minutes up to multi-day readouts (`Xd Yh Zm Ws`) as a fallback beyond the watchdog limit.
- 📦 **Terraform packaging & resource adoption:** Every `terraform apply` triggers `null_resource.build_lambda_zip` (`bash ./build_lambda.sh`), cleaning old artifacts, installing/filtering dependencies, building a fresh zip with logs, and updating Lambda via AWS CLI from the local working copy. `import_existing.sh` can import pre-existing AWS resources into Terraform state before changes are applied.

For full packaging notes and edge cases, see [BUGS.md](BUGS.md) and [Roadmap.md](Roadmap.md).

---

## 🚀 Deployment & Setup

### Option A: Local / Edge Stack with Docker Compose (`infra/docker-compose.yaml`)

1. Create `infra/.env` with the required database and security settings:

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
   ```

2. Build and start the containers from `infra/`:

   ```bash
   cd infra
   docker compose up -d --build
   ```

   - **Frontend:** `http://localhost:8080` (`irrigation-FE`)
   - **Backend API:** `http://localhost:8001` (`irrigation-BE`, Uvicorn with the 5-minute watchdog cron)
   - **Database:** `irrigation-db` (`postgres:15-alpine`, persistent `postgres_data` volume)

### Option B: Edge Provisioning with Ansible (`infra/ansible_docker/`)

Tested on **Fedora / Linux** and **Debian / Ubuntu** (use **WSL2** on Windows). Create `inventory.ini` from `inventory_example.ini`. The two playbooks are separate workflows:

1. **Git-synced deployment — `irrigation.yml` (source of truth from GitHub):**
   Retrieves the application source from the configured remote Git repository and branch (`master` into `/opt/irrigation-repo` in the current workflow), renders `.env` from `env.j2`, starts the Docker Compose stack, and configures cron jobs for log retention (every 4h) and the watchdog (every 5m). Uncommitted local changes are not included until pushed.

   ```bash
   ansible-playbook -i infra/ansible_docker/inventory.ini \
     infra/ansible_docker/irrigation.yml \
     -e "db_password=... irrigation_api_key=... jwt_secret=..."
   ```

2. **Local working-tree deployment — `irrigation_local.yml` (testing local changes):**
   Stages local working-copy changes and recreates the containers so you can test backend, frontend or Compose edits before pushing to `master`.

   ```bash
   ansible-playbook -i infra/ansible_docker/inventory.ini \
     infra/ansible_docker/irrigation_local.yml
   ```

### Option C: AWS Serverless Deployment with Terraform (`infra/terraform_aws/`)

1. Create `infra/terraform_aws/terraform.tfvars` based on `terraform.tfvars.example`:

   ```hcl
   aws_region           = "eu-central-1"
   environment          = "prod"
   project_name         = "smart-irrigation"
   frontend_bucket_name = "your-frontend-bucket-name"
   lambda_zip_path      = "../aws_deploy/lambda.zip"
   cors_origins         = ["[https://irrigation.velkorizov.com](https://irrigation.velkorizov.com)"]
   ```

2. Initialize Terraform and apply:

   ```bash
   cd infra/terraform_aws
   terraform init
   bash ./import_existing.sh   # optional: import resources that already exist in AWS
   terraform apply
   ```

   `terraform apply` operates on the local working directory, triggers `build_lambda.sh` to package the Lambda archive, and updates the AWS resources (Lambda, API Gateway, DynamoDB, S3).

   > **Security:** Never commit `terraform.tfstate`, `terraform.tfstate.backup`, or a `terraform.tfvars` file containing live secrets.

---

## 🛡️ Over-Watering Watchdog (`watchdog.py`)

`watchdog.py` scans active (`on`) zones and calculates each zone's elapsed runtime from its recorded activation timestamp. If a zone exceeds `MAX_WATERING_MINUTES` (default: **60 minutes**), the watchdog switches it off and records `last_watered` and `last_watered_duration`.

In the Docker deployment, it runs through a 5-minute cron job in the backend container. It can also be triggered manually through `POST /api/v1/zones/watchdog`, protected by `X-API-KEY`.

- **Optional alert hooks (code-ready / not yet provisioned):** `watchdog.py` contains notification helpers for `ntfy` (`NTFY_TOPIC`, `NTFY_URL`) and Amazon SNS (`SNS_TOPIC_ARN`, `AWS_REGION`), which remain disabled (`""`) until provisioned in a future iteration.

---

## 🔄 GitHub Actions — CI & Quality Checks

| Workflow | Main checks |
| :--- | :--- |
| `Irrigation_CI.yml` | Ruff, `yamllint`, non-blocking `pip-audit`, PostgreSQL 15 service with `pytest -v`; on `master`/`main` also frontend syntax/template checks and FastAPI `TestClient` smoke checks |
| `CI_terraform.yml` | Terraform `fmt`/`init`/`validate`, non-blocking `gitleaks` and `ansible-lint` (`ACC`, `master`, `main`) |
| `terraform.yml` | Terraform auto-format on `dev` pushes, validation, `gitleaks` and Ansible checks |
| `Universal_CI.yml` | Multi-language lint/autofix on `dev` pushes and `ACC` PRs (YAML, Python, HTML, Bash, CSS, JS, SQL) plus `gitleaks` |

These checks run in GitHub Actions; individual tools and tests can also be run locally.

| `Sync_Standalone_Repo.yml` | Mirrors validated `master` changes to the standalone portfolio/deployment repository |

---

## 🧰 Configuration, Ignore Rules & Ansible Templates

- **Repository hygiene:** `.gitignore`, `.gitleaksignore` and `.yamllint` exclude virtual environments, IDE files, generated build artifacts, `infra/.env`, `*.tfstate*`, `*.tfvars`, `frontend/config.js`, `inventory.ini` and logs. `.gitleaksignore` records one known test-fixture exception, and `.yamllint` extends the default rules with a 140-character line limit.
- **Ansible inventory & environment:** Create `inventory.ini` using `inventory_example.ini`. `env.j2` renders the Edge environment (`ENVIRONMENT=edge`, `DB_TYPE=postgres`, database credentials, auth secrets and CORS values).
- **Terraform example configuration:** `terraform.tfvars.example` documents non-secret starter values for region, environment, project name, frontend bucket, Lambda package path and CORS origins.

---

## 📊 Known Limitations & Backlog

- **Global zone cap (`BUG-005`):** `MAX_ZONES = 30` limits total zone records across the table for cost control (`MAX_ZONES_PER_USER = 20` limits zones per user).
- **Log-retention cron (`BUG-006`):** The 4-hour PostgreSQL cleanup job targets `irrigation_logs`, which is absent in the active schema (non-blocking).
- **Physical hardware & telemetry:** Toggle updates logical zone state in DB; physical relay drivers and soil-humidity telemetry persistence/automation remain deferred.
- **Planned hardening & repo separation:** CloudFront with Origin Access Control (OAC), closing PostgreSQL host port `5432`, per-zone relay cooldown/idempotency, outbound WAN hardware control, and extracting a dedicated deployment repository.
- **Deployment repository separation (Planned):** Automated promotion/sync workflow from `master` to a standalone showcase/deployment repository is planned next (tracked in [Roadmap.md](Roadmap.md)).

---

## 🧪 Running Checks Locally

```bash
# Unit and API/router integration tests (including BUG-001 IDOR isolation tests)
pytest

# Ruff linter (configured via ruff.toml)
ruff check .
```

## 📚 Documentation

- **[Roadmap.md](Roadmap.md):** Completed phases, deferred telemetry and water-usage calculations, dedicated-repository work, and hardware/WAN relay plans.
- **[BUGS.md](BUGS.md):** Resolved bugs (`BUG-001`–`BUG-004`), intentional limits (`BUG-005`), open non-blocking items (`BUG-006`) and engineering notes.

## 🤝 Contributing

This repository is maintained primarily as a personal portfolio project. Direct pushes to `master` and `dev` are restricted.

- **Bug reports & ideas:** Open an **Issue** with context and reproduction steps.
- **Code changes:** Fork the repository, create a branch from `dev` (e.g., `feature/<name>`), run local checks (`pytest`, `ruff check .`), and open a **Pull Request** targeting `dev`  for review and CI validation before any promotion to `master`.

## 👤 Author

**Velko Rizov** · [vrizov5@gmail.com](mailto:vrizov5@gmail.com) · [velkorizov.com](https://velkorizov.com)

## 📄 License

This is a personal engineering and portfolio project. No formal open-source reuse terms are granted unless a `LICENSE` file is added to the repository.
````