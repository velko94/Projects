# Known Issues, Bugs & Release Checklist — Ravna Project

Tracking document for open issues, security/hardware risks, resolved fixes, and pending setup items before final release and showcase.

| ID | Area | Status | Notes |
| :--- | :--- | :--- | :--- |
| `BUG-001` | `backend` | Fixed (2026-12-30) | Owner isolation enforced on `delete` and `toggle` |
| `BUG-002` | `backend` / `infra` | Fixed (2026-12-30) | Fail-fast `JWT_SECRET` + Terraform `random_password` |
| `BUG-003` | `backend` / `infra` | Fixed (2026-12-30) | Fail-fast `IRRIGATION_API_KEY` + `401`/`200` verified |
| `BUG-004` | `backend` / `infra` | Fixed (2026-12-30) | Aligned `DYNAMODB_TABLE_USERS` and `DYNAMODB_TABLE_ZONES` |
| `BUG-005` | `backend` | Won't Fix / By Design | Global zone cap (`MAX_ZONES`) kept for cost control |
| `BUG-006` | `edge` / `docker` / `cron` | Open (non-blocking) | Missing `irrigation_logs` table on 4-hour cleanup cron |

---

## 🔴 Open Issues (Non-Blocking / Pre-Release)

- **[BUG-006] Edge cron retention fails due to missing `irrigation_logs` table** — **Status:** Open (non-blocking)
  - **Area:** `edge` / `docker` / `cron`
  - **Symptom:** Both Ansible playbooks schedule `DELETE FROM irrigation_logs` every 4 hours, but the table/migration is absent in the active schema/volume; container startup is unaffected.
  - **Fix:** Verify migrations/volume mount for `irrigation_logs` or guard the cron job so missing-table states are explicitly reported.

---

## ⚪ By Design / Accepted Trade-Offs

- **[BUG-005] `_trim_old_zones` deletes zones globally across all users** — **Status:** Won't Fix / By Design (2026-12-30)
  - **Area:** `backend` (`database/dynamo_repo.py`)
  - **Context:** Intentional cost-control cap to avoid paying for stale records in a personal/low-cost deployment; documented in `README.md`.

---

## 🔵 Minor Notes, Hardware Safeguards & Technical Debt

- **[NOTE-001] Control plane vs. real hardware execution** — Control plane and REST API only (`toggle` updates state; full `telemetry` persistence/evaluation and relay drivers are deferred to `Roadmap.md`).
- **[NOTE-002] Zone switching & relay protection** — Add per-zone cooldown (`last_switched_at`), idempotency for duplicate `ON` requests, and UI toggle locking/timers to protect mechanical relays.
- **[NOTE-003] Terraform `null_resource` with `timestamp()` and CLI updates** — Forces rebuild/update on every apply; prefer `source_code_hash` and `archive_file` over time.
- **[NOTE-004] Public HTTP S3 website vs. CloudFront with OAC** — Move from direct public HTTP S3 website exposure to CloudFront + OAC where appropriate.
- **[NOTE-005] AWS Account ID in S3 bucket name** — Non-secret, but unnecessary in public repo artifacts.
- **[NOTE-006] PostgreSQL port `5432` exposed on host** — Keep Postgres internal to the Docker network on edge nodes instead of publishing port `5432`.
- **[NOTE-007] Rate-limiter state across Lambda instances** — In-memory limits are not shared across Lambda execution environments; verify `SlowAPIMiddleware` enforcement.
- **[NOTE-008] JWT in `localStorage` & short TTL** — Carry XSS/session-interruption trade-offs in mind until refresh/cookie flows are evaluated.
- **[NOTE-009] Hex-encoded bcrypt hash & Terraform remote state** — Functional, though remote state backend is still pending for Terraform.
- **[NOTE-010] Test suite & CI hygiene gaps** — Expand DynamoDB/integration coverage (`moto` in CI), deduplicate repository overrides in `tests/test_zones.py`, and remove DB-state coupling in `tests/test_auth.py`.
- **[NOTE-011] Secrets & Terraform state hygiene** — Historical `terraform.tfstate*` files contained generated `IRRIGATION_API_KEY` and `JWT_SECRET` values; rotate secrets if ever exposed and keep state/tfvars out of git.
- **[NOTE-012] Ansible, Compose & CI config drift** — Replace placeholder credentials via Vault/`-e`, note that `irrigation_local.yml` uses a machine-specific path, check `x-api-key` in API Gateway CORS headers, guard `import_existing.sh` when `terraform.tfvars` is absent, verify `irrigation-db` healthcheck/env (`DB_HOST`), align `verify_api_key` across `routers/zones.py` and `backend/security.py`, reconcile Ansible paths/`gitleaks` flags/`contents: write` filters in workflows, and clean `.gitignore` / `inventory_example.ini` / `terraform.tfvars.example`.

---

## 🟢 Fixed

- **[BUG-001] IDOR in zone `delete` and `toggle` routes** — **Fixed:** 2026-12-30
  - **Area:** `backend` (`routers/zones.py`, `database/postgres_repo.py`, `database/dynamo_repo.py`)
  - **Resolution:** Enforced `owner=current_user` across routes and repositories; router isolation tests are present in `tests/test_zones.py`.

- **[BUG-002] Potential publicly known JWT secret in Lambda** — **Fixed:** 2026-12-30
  - **Area:** `backend` (`security.py`) / `infra` (Terraform `providers.tf`, `lambda_api.tf`)
  - **Resolution:** Removed hardcoded fallback in `_get_jwt_secret()` and provisioned `random_password.jwt_secret` in Terraform.

- **[BUG-003] Telemetry endpoint accepts requests without an API key** — **Fixed:** 2026-12-30
  - **Area:** `backend` (`config.py`) / `infra` (Terraform `lambda_api.tf`)
  - **Resolution:** Enabled fail-fast `IRRIGATION_API_KEY` validation, injected it via Terraform, and verified `401` without key / `200` with key on `/PROD/api/v1/telemetry/`.

- **[BUG-004] Environment variable name mismatch across Terraform and application code** — **Fixed:** 2026-12-30
  - **Area:** `backend` (`database/dynamo_repo.py`) / `infra` (Terraform `lambda_api.tf`)
  - **Resolution:** Updated `aws_lambda_function.api` environment variables in `lambda_api.tf` to `DYNAMODB_TABLE_USERS` and `DYNAMODB_TABLE_ZONES` to match the DynamoDB repositories.