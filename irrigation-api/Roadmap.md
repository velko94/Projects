# 🗺️ Project Roadmap — Smart Irrigation IoT & Cloud Architecture (Ravna Project)

*Last updated: December 8, 2026 | Region: `eu-central-1`*

---

## 🌐 Current Endpoints & Environments

- **Cloud API Gateway (`PROD`):** `https://9by77sa280.execute-api.eu-central-1.amazonaws.com/PROD`
- **Cloud Frontend (S3 Website):** `http://irrigation-api-fe-velko-125570278217-eu-central-1-an.s3-website.eu-central-1.amazonaws.com`
- **Local / Edge Frontend:** `http://0.0.0.0:8080` (and `<VM_IP>:8080` over local network / VPN)

---

## ✅ Completed Work (Phases 1–3 & Core Fixes)

- [x] **Multi-tenancy & Zone Repository:** User ownership (`owner_id` / `username`), `get_current_user` protection on zone routes, and filtering in PostgreSQL and DynamoDB repositories.
- [x] **Cloud Serverless & Frontend Hosting:** FastAPI + Mangum on AWS Lambda (`DB_TYPE=dynamo`, `users` and `zones` tables in DynamoDB) and static frontend (`index.html`, `app.js`, `style.css`) on S3.
- [x] **Edge Automation (Ansible & Docker):** `playbook.yml` for Docker/Docker Compose setup, `.env` configuration, container startup, and periodic local DB cleanup.
- [x] **CI/CD Baseline:** GitHub Actions workflows with `ruff`, `yamllint`, `pytest`, and Terraform CI checks.
- [x] **Backend & Frontend Polish:** Zone renaming, shared DB schema / base model helper, HTML template separation from JS (`app.js`), input validation (alphanumeric/spaces without special chars/regex/injection), `Too Many Attempts` handling, and loading indicator/message for slow AWS requests (~6s login/cold-start).

---

## 🚧 Remaining Tasks Before Final Release & Showcase

### 1. API, Telemetry & Water Usage Calculation
- [ ] **Split `/telemetry/`:** Separate `GET` (reading telemetry from DB) and `POST` (accepting humidity and temperature from sensors and returning watering recommendation when humidity is below 30%).
- [ ] **Water Consumption Math:** Calculate water usage based on hose/drip parameters (hourly flow rate, pipe diameter $\phi$, and drip spacing) plus watering duration.
- [ ] **Lambda Concurrency & Infra Startup:** Set a Lambda concurrency limit if placing a load balancer in front, and centralize `infra` startup/provisioning for the API.

### 2. Domain, SSL, Routing & Security
- [ ] **Custom Domain & SSL:** Purchase/configure domain and attach free SSL certificate to API Gateway / CloudFront.
- [ ] **CloudFront & Portfolio Routing (`vizitka`):** Connect current AWS setup with CloudFront and configure subdomains from the portfolio site (`vizitka`) to route to Docker or AWS.
- [ ] **API & DDoS Protection:** Configure API Gateway rate limiting and baseline AWS Shield.

### 3. Monitoring, Alerts & Extended CI
- [ ] **Watchdog & Health Checks:** Add periodic check (`> 60` min active watering alert/shutoff), `/health` checks, and notifications (AWS CloudWatch / EventBridge / SNS and local Docker `ntfy` + failure counter over VPN).
- [ ] **Extra CI & Cross-Platform Notes:** Add optional checks (`pip-audit`, `gitleaks`, `ansible-lint`) and note Windows compatibility differences vs. Linux where Ansible/Terraform are tested.

### 4. Frontend Visual Refresh (UI & Assets)
- [ ] **Header, Footer & Favicon:** Add a clean header and footer plus a favicon in `index.html`.
- [ ] **Nature Palette & Meadow/Greenery Background:** Apply a cohesive green color palette with a meadow/greenery background and contrast overlay/cards so text and controls stay readable.
- [ ] **Zone Images:** Add images for zones (at least dummy/placeholder/default images for starters).

### 5. Standalone Repo, Documentation & Showcase
- [ ] **Extract Standalone Repository:** Move the project into its own dedicated repository with clean structure and no leftover local/sensitive artifacts.
- [ ] **Final `README.md`:** Document architecture, endpoints/domain, `config.js`, local/VM Docker setup (`<VM_IP>:8080`), Ansible usage, and Windows vs. Linux notes.
- [ ] **LinkedIn Showcase:** Record a short video/GIF demo of the Cloud and Edge setup.

### 🏆 Bonus / Final Boss: Real Hardware & WAN Relay Control (Product-Ready)
*Goal: Connect real Tuya relays and solenoid valves via an outbound WAN edge controller with strong security, fail-safe protection, and clean multi-tenant/product structure.*

- [ ] **Hardware & Bench Safety Setup:**
  - Wire Tuya relays with solenoid valves and test on a safe bench/low-load setup before live irrigation.
  - Document exact relay mapping (`zone_id` -> relay/channel), power ratings, and physical fail-safe behavior.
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