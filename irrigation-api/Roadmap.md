# 🗺️ Project Roadmap — Smart Irrigation IoT & Cloud Architecture (Ravna Project)

*Last updated: December 30, 2026 | Region: `eu-central-1`*

---

## 🌐 Current Endpoints & Environments

- **Cloud App & API (`PROD`):** `https://irrigation.velkorizov.com` (backed by AWS API Gateway / Lambda & S3/CloudFront)
- **Local / Edge Frontend:** `http://0.0.0.0:8080` (and `<VM_IP>:8080` over local network / VPN)
- **Portfolio / Vizitka Target (separate deliverable):** `velkorizov.com` / `www.velkorizov.com`
---

## ✅ Completed Work (Phases 1–4 & Core Hardening)

- [x] **Multi-tenancy & Zone Repository:** User ownership (`owner_id` / `username`), `get_current_user` protection on zone routes, IDOR fixes (`BUG-001`), and filtering in PostgreSQL and DynamoDB repositories.
- [x] **Cloud Serverless & Auth Hardening:** FastAPI + Mangum on AWS Lambda (`DB_TYPE=dynamo`, `DYNAMODB_TABLE_USERS` / `DYNAMODB_TABLE_ZONES` aligned), fail-fast `JWT_SECRET` & `IRRIGATION_API_KEY` via Terraform (`BUG-002`, `BUG-003`, `BUG-004`), and global zone cap (`BUG-005`) documented as by-design cost control.
- [x] **Edge Automation (Ansible & Docker):** `playbook.yml` for Docker/Docker Compose setup, `.env` configuration, container startup, and periodic local DB cleanup.
- [x] **CI/CD Baseline:** GitHub Actions workflows with `ruff`, `yamllint`, `pytest`, and Terraform CI checks.
- [x] **Domain, SSL, Routing & Security (Phase 2):** Custom domain/routing setup, CloudFront integration, and CORS/API protection baseline.
- [x] **Monitoring, Alerts & Extended CI (Phase 3):** Watchdog (`> 60` min active watering shutoff), optional `ntfy`/SNS alert support, `/health` checks, and optional security/lint notes.
- [x] **Frontend Visual Refresh (Phase 4):** Header, footer, favicon, nature/meadow palette, and zone imagery/placeholders.
- [x] **Backend & Frontend Polish:** Zone renaming, shared DB schema / base model helper, HTML template separation from JS (`app.js`), input validation, `Too Many Attempts` handling, and loading indicator/message for cold starts.

---

## ⏸️ Deferred / Later Scope

### 1. API, Telemetry & Water Usage Calculation (Deferred)
- [ ] **Split `/telemetry/`:** Separate `GET` (reading telemetry from DB) and `POST` (accepting humidity and temperature from sensors and returning watering recommendation when humidity is below 30%).
- [ ] **Water Consumption Math:** Calculate water usage based on hose/drip parameters (hourly flow rate, pipe diameter, and drip spacing) plus watering duration.
- [ ] **Lambda Concurrency & Infra Startup:** Set a Lambda concurrency limit if placing a load balancer in front, and centralize `infra` startup/provisioning for the API.

---

## 🚧 Remaining Tasks Before Final Release & Showcase

### 5. Standalone Repo, Documentation, Verification & Showcase
- [ ] **Extract Standalone Repository:** Move the project into its own dedicated repository with clean structure and no leftover local/sensitive artifacts.
- [ ] **Final `README.md` & `bugs.md` Sync:** Document control-plane boundary, endpoints/domain, `config.js`, local/VM Docker setup, Ansible usage, Linux/WSL notes, and keep `bugs.md` as the single source of truth for issues.
- [ ] **Targeted CI & Runtime Checks:** Add lightweight HTML/CSS/JS syntax checks in CI, verify AWS `/health` and DynamoDB watchdog (`> 60` min shutoff), and log the missing `irrigation_logs` table/retention issue in the edge cron job.
- [ ] **Portfolio Site (`vizitka`) Rollout (External Checklist):** Complete S3 private bucket (no public ACL), CloudFront distribution (`velkorizov.com`, `www.velkorizov.com`, `us-east-1` cert, `index.html`), and Cloudflare CNAMEs + `dig`/browser verification.
- [ ] **LinkedIn Showcase:** Record a short video/GIF demo of the Cloud and Edge setup.

### 🏆 Bonus / Final Boss: Real Hardware & WAN Relay Control (Product-Ready)
*Goal: Connect real Tuya relays and solenoid valves via an outbound WAN edge controller with strong security, fail-safe protection, and clean multi-tenant/product structure.*

- [ ] **Hardware & Bench Safety Setup:**
  - Wire Tuya relays with solenoid valves and test on a safe bench/low-load setup before live irrigation.
  - Document exact relay mapping (`zone_id` -> relay/channel), power ratings, and physical fail-safe behavior.
- [ ] **Relay Protection & Idempotency:**
  - Enforce per-zone cooldown/lockout (`last_switched_at`, e.g., `3–5s` test / `10–15s` valves) returning `429`/`409` with a clear wait message.
  - Add no-op/idempotency check so duplicate `ON` requests do not enqueue extra relay commands.
  - Lock the UI toggle button (disabled + timer/spinner) until cooldown completes or controller `ack` returns.
- [ ] **Outbound WAN Edge Agent (No Open Inbound Ports):**
  - Build an edge controller service (Raspberry Pi or equivalent node) that initiates outbound HTTPS requests to the API (poll / long-poll / heartbeat) instead of exposing inbound ports behind NAT/firewall.
  - Implement a command flow (`queued` -> `acked` / `failed`) with `command_id` idempotency and `expires_at` so stale commands are never replayed late.
- [ ] **Device Security & Multi-Tenant Readiness:**
  - Use dedicated per-device credentials/tokens (separate from user login sessions), stored hashed server-side, with token rotation/revocation support.
  - Track device `last_seen_at`, `online/offline` status, and last relay error per user/tenant for clear UI visibility.
- [ ] **Local Fail-Safe & Relay Driver Architecture:**
  - Implement a local fail-safe watchdog on the controller: if WAN/API connectivity drops beyond threshold or runtime exceeds max limit, force valves `OFF` locally and log the event.
  - Separate `tuya_driver` (relay ON/OFF/state + retries) from `agent` loop and config so hardware calls can be tested/mocked cleanly and swapped or extended later.
- [ ] **End-to-End Verification:**
  - Verify `ON` / `OFF` switching from the UI over WAN, command `ack` and UI state sync, simulated internet drop fail-safe shutoff, and `> 60` min over-watering alert/shutoff.