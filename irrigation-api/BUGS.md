# Known Issues, Bugs & Release Checklist — Ravna Project & Portfolio (`vizitka`)

Tracking document for open issues, security/hardware risks, and pending setup items before final release and showcase.

---

## 🔴 Critical Issues (Fix Before Release / Showcase)

- **[BUG-001] IDOR in zone `delete` and `toggle` routes** — **Status:** Resolved (2026-12-30)
  - **Area:** `backend` (`routers/zones.py`, `database/postgres_repo.py`, `database/dynamo_repo.py`)
  - **Symptom:** Any authenticated user could delete or toggle another user's zone by ID.
  - **Root cause:** `delete_zone` and `toggle` did not pass `owner` to the repository layer, whereas the repository only filtered by `owner` when provided.
  - **Resolution:**
    - Passed `owner=current_user` consistently in `DELETE /api/v1/zones/{zone_id}` and `POST /api/v1/zones/{zone_id}/toggle`.
    - Enforced owner filtering in both `PostgresZoneRepository` and `DynamoZoneRepository` (`delete_zone` and `toggle_zone`).
    - Added negative and positive router isolation tests (`test_idor_delete_and_toggle_via_router` and `test_owner_can_toggle_and_delete_own_zone`) in `tests/test_zones.py`.

- **[BUG-002] Potential publicly known JWT secret in Lambda**
  - **Area:** `backend` (`security.py`) / `infra` (Terraform)
  - **Symptom:** Lambda may sign/verify tokens using the default secret `super_secret_irrigation_jwt_key_change_in_production`.
  - **Root cause:** `security.py` defines a default secret fallback and Terraform does not set `JWT_SECRET` on the Lambda function.
  - **Fix:** Verify whether `JWT_SECRET` is configured manually in the AWS console, enforce a strong secret via Terraform/environment configuration, and remove insecure defaults in production.

- **[BUG-003] Telemetry endpoint accepts requests without an API key**
  - **Area:** `backend` (`config.py` / telemetry route) / `infra` (Terraform)
  - **Symptom:** Requests without an API key header can reach the telemetry endpoint.
  - **Root cause:** The fail-fast check for `IRRIGATION_API_KEY` in `config.py` is commented out, and Terraform does not inject `IRRIGATION_API_KEY` into Lambda; when unset, `None != None` evaluates to `False` and bypasses enforcement.
  - **Fix:** Uncomment and enforce the fail-fast check, and configure `IRRIGATION_API_KEY` cleanly in deployment/Terraform.

- **[BUG-004] Environment variable name mismatch across Terraform and application code (`ACC` vs. `PROD` tables)**
  - **Area:** `backend` / `infra` (Terraform)
  - **Symptom:** `ACC` Lambda can end up using default table names (`users` and `zones`), touching production tables instead of isolated environment tables.
  - **Root cause:** Terraform sets `USERS_TABLE` and `ZONES_TABLE`, while the application reads `DYNAMODB_TABLE_USERS` and `DYNAMODB_TABLE_ZONES`.
  - **Fix:** Align environment variable names across Terraform and application code and verify `ACC` vs. `PROD` table bindings.

- **[BUG-005] `_trim_old_zones` deletes zones globally across all users**
  - **Area:** `backend` (zones repository/service)
  - **Symptom:** Once total zones in the table exceed 30, the oldest zones are deleted across all users regardless of ownership.
  - **Root cause:** Global table trim logic acts like a demo cap rather than a per-user/tenant policy.
  - **Fix:** Scope cleanup/limits per user/tenant or adjust retention logic for multi-user behavior.

---

## 🟡 Portfolio (`vizitka`) Setup Steps Still to Finish / Polish

- **[VIZ-001] Private S3 bucket for `vizitka` static assets (including `assets/cv.pdf`)**
  - **Area:** `infra` / `vizitka` (`velkorizov.com`, `www.velkorizov.com`)
  - **Status:** Pending / verify configuration.
  - **Notes:** Keep static files (including `assets/cv.pdf`) in a private S3 bucket with public access blocked via ACL / Block Public Access.

- **[VIZ-002] CloudFront distribution for `vizitka` (`velkorizov.com` & `www.velkorizov.com`)**
  - **Area:** `infra` / `vizitka`
  - **Status:** Pending / verify configuration.
  - **Notes:** Configure CloudFront with the S3 origin, alternate domain names (`velkorizov.com` and `www.velkorizov.com`), a valid certificate from `us-east-1`, and `index.html` as the default root object.

- **[VIZ-003] Cloudflare DNS `CNAME` records and verification for `vizitka`**
  - **Area:** `dns` / `vizitka`
  - **Status:** Pending / verify configuration.
  - **Notes:** Configure `@` (`velkorizov.com`) and `www` pointing to `*.cloudfront.net` (with appropriate CNAME flattening / proxy settings) and verify resolution and responses with `dig` and in the browser.

- **[VIZ-004] Finalize `vizitka` content, assets, and routing polish**
  - **Area:** `vizitka` / `infra`
  - **Status:** In progress.
  - **Notes:** Complete remaining content/asset updates on the portfolio site and ensure any linked project/subdomain routes work cleanly end-to-end.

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

- *(Move resolved items here with date and commit/PR reference as they are fixed.)*