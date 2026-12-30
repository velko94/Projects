# Known Issues, Bugs & Release Checklist — Ravna Project & P

Tracking document for open issues, security/hardware risks, and pending setup items before final release and showcase.

| ID | Area | Status | Notes |
| :--- | :--- | :--- | :--- |
| `BUG-001` | `backend` | Fixed (2026-12-30) | Owner isolation enforced on `delete` and `toggle` |
| `BUG-002` | `backend` / `infra` | Fixed (2026-12-30) | Fail-fast `JWT_SECRET` + Terraform `random_password` |
| `BUG-003` | `backend` / `infra` | Fixed (2026-12-30) | Fail-fast `IRRIGATION_API_KEY` + `401`/`200` verified |
| `BUG-004` | `backend` / `infra` | Open / Pending alignment | Env var names still differ unless fallback or TF update is applied |
| `BUG-005` | `backend` | Won't Fix / By Design | Global zone cap (`MAX_ZONES`) kept for cost control |

---

## 🔴 Critical / Open Issues (Fix Before Release / Showcase)

- **[BUG-005] `_trim_old_zones` deletes zones globally across all users** — **Status:** Won't Fix / By Design (2026-12-30)
  - **Area:** `backend` (`database/dynamo_repo.py`)
  - **Symptom:** Once total zones exceed `MAX_ZONES`, the oldest zones are deleted across all users regardless of ownership.
  - **Context:** Intentional cost-control cap to avoid paying for stale records in a personal/low-cost deployment.
  - **Resolution:** Kept global trim behavior as designed; documented in `README.md`.

- **[BUG-006] Edge cron retention fails due to missing `irrigation_logs` table** — **Status:** Open (non-blocking)
  - **Area:** `edge` / `docker` / `cron`
  - **Symptom:** Retention cleanup does not execute as intended because `irrigation_logs` is absent in the active schema/volume; container startup is unaffected.
  - **Fix:** Verify migrations/volume mount for `irrigation_logs` or guard the cron job so missing-table states are explicitly reported.
  - 
---

## 🔵 Minor Notes, Hardware Safeguards & Backlog

- **[NOTE-001] Control plane vs. real hardware execution**
  - **Area:** `architecture` / `edge`
  - **Notes:** The main repository currently acts primarily as a control plane (`toggle` updates database state; `telemetry` currently returns a message without persisting full sensor history, with no controller firmware in this repo). If firmware lives in a separate repository, link it clearly in `../README.md`.

- **[NOTE-002] Zone switching & relay protection (cooldown, idempotency, UI lock)**
  - **Area:** `backend` / `frontend` / `edge`
  - **Notes:** Rapid switching (`ON -> OFF -> ON`) on a zone can stress or weld mechanical relay contacts under inductive solenoid valve loads.
    - **Per-zone cooldown (debounce / lockout):** Track `last_switched_at` per zone in backend (and in local edge agent before relay actuation); reject premature switches within the minimum window (e.g., `3–5s` for testing, `10–15s` for real valves) with `429` or `409` and a clear wait message.
    - **No-op / Idempotency check:** If a zone is already `ON` and another `ON` request arrives, do not enqueue a duplicate command to the relay.
    - **UI button lock:** Disable the zone toggle button during an active request/cooldown with a short timer or spinner until cooldown completes or controller `ack` returns.

- **[NOTE-003] Terraform `null_resource` with `timestamp()` and manual CLI updates**
  - **Area:** `infra` (Terraform)
  - **Notes:** Using `timestamp()` in `null_resource` forces execution on every `apply`, and `update-function-code` via CLI bypasses Terraform state. Prefer `source_code_hash` and `archive_file`.

- **[NOTE-004] Public HTTP S3 website vs. CloudFront with OAC**
  - **Area:** `infra`
  - **Notes:** Replace direct public HTTP S3 website exposure where appropriate with CloudFront + Origin Access Control (OAC).

- **[NOTE-005] AWS Account ID in S3 bucket name**
  - **Area:** `infra` / `repo`
  - **Notes:** Bucket naming includes the AWS account ID; not a secret, but unnecessary in public repo artifacts.

- **[NOTE-006] PostgreSQL port `5432` exposed on host in Docker Compose**
  - **Area:** `edge` / `docker`
  - **Notes:** Keep PostgreSQL internal to the Docker network on edge nodes instead of publishing port `5432` on the host interface.

- **[NOTE-007] In-memory rate limiter behavior across Lambda instances**
  - **Area:** `backend`
  - **Notes:** An in-memory rate limiter does not share state across separate Lambda execution environments, and a default `10/min` limit is not enforced without `SlowAPIMiddleware`.

- **[NOTE-008] JWT stored in `localStorage` with short TTL and no refresh flow**
  - **Area:** `backend` / `frontend` (auth)
  - **Notes:** Storing JWTs in `localStorage` carries XSS exposure, and a 5-minute lifetime without refresh can interrupt active sessions.

- **[NOTE-009] Hex-encoded bcrypt hash & missing Terraform remote state**
  - **Area:** `backend` / `infra`
  - **Notes:** Password hashes use hex encoding (functional, though unusual), and Terraform lacks configured remote state.

- **[NOTE-010] Test coverage gaps (`moto`, CI, and IDOR test)**
  - **Area:** `tests` / `ci`
  - **Notes:** Only ~12 tests exist currently, with no DynamoDB tests (`moto` is excluded from the Lambda package but missing from CI) and no test covering owner isolation (`#BUG-001`).

---

## 🟢 Fixed

- **[BUG-001] IDOR in zone `delete` and `toggle` routes** — **Fixed:** 2026-12-30
  - **Area:** `backend` (`routers/zones.py`, `database/postgres_repo.py`, `database/dynamo_repo.py`)
  - **Resolution:** Enforced `owner=current_user` across routes and repositories; added router isolation tests in `tests/test_zones.py`.

- **[BUG-002] Potential publicly known JWT secret in Lambda** — **Fixed:** 2026-12-30
  - **Area:** `backend` (`security.py`) / `infra` (Terraform `providers.tf`, `lambda_api.tf`)
  - **Resolution:** Removed hardcoded fallback in `_get_jwt_secret()` and provisioned `random_password.jwt_secret` in Terraform.

- **[BUG-003] Telemetry endpoint accepts requests without an API key** — **Fixed:** 2026-12-30
  - **Area:** `backend` (`config.py`) / `infra` (Terraform `lambda_api.tf`)
  - **Resolution:** Enabled fail-fast `IRRIGATION_API_KEY` validation, injected it via Terraform, and verified `401` without key / `200` with key on `/PROD/api/v1/telemetry/`.
    
- **[BUG-004] Environment variable name mismatch across Terraform and application code (`ACC` vs. `PROD` tables)** — **Fixed:** 2026-12-30
  - **Area:** `backend` (`database/dynamo_repo.py`) / `infra` (Terraform `lambda_api.tf`)
  - **Resolution:** Updated `aws_lambda_function.api` environment variables in `lambda_api.tf` to `DYNAMODB_TABLE_USERS` and `DYNAMODB_TABLE_ZONES` to match `DynamoUserRepository` and `DynamoZoneRepository`.