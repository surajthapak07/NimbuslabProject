# NimbusLab — 3-Minute Viva Cheat Sheet

## 1. Where the Key Code Lives
| Feature / Question | Exact File |
|---|---|
| All Page 1 system parameters (4 hosts, 16 cores, 32 GB RAM, 1.5× CPU overcommit, rates, OS images) | `backend/src/config/systemParams.js` |
| Mandatory `GET /health` endpoint | `backend/src/routes/healthRoutes.js` |
| Best-Fit / First-Fit placement + exact rejection reasons | `backend/src/services/placementService.js` |
| Event-log metering & billing (never time since creation!) | `backend/src/services/billingService.js` |
| VM lifecycle (Create, Start w/ auto-migrate, Stop, Terminate, Live Migrate) | `backend/src/services/vmService.js` |
| Consolidation (FFD bin-packing + energy saved) | `backend/src/services/consolidationService.js` |
| Auto-scaling evaluation | `backend/src/services/autoscaleService.js` |
| Heatmap snapshots | `backend/src/services/metricsService.js` |
| Optional AI plain-English VM sizer | `backend/src/services/aiSizerService.js` |
| PostgreSQL schema (all tables + indexes) | `backend/src/db/schema.sql` |
| JWT Auth + Tenant Isolation middleware | `backend/src/middleware/auth.js` |

## 2. Quick Answers to Likely Viva Questions
- **Why is CPU overcommitted (1.5×) but RAM isn't?**
  VMs rarely use 100% CPU at the exact same millisecond, so hypervisors time-slice 16 physical cores across 24 vCPUs safely. Overcommitting RAM causes severe disk swapping or OOM kills, so RAM stays strictly capped at 32 GB per host.
- **What happens when a VM is Stopped?**
  `status` becomes `'stopped'`, its `host_id` stays unchanged, its vCPU and RAM are immediately released back to that host's free pool, and a `VM_STOPPED` event closes the billing interval.
- **How do you prevent double-booking when two users create VMs at the exact same time?**
  Every placement/migration runs inside a PostgreSQL transaction using `pg_advisory_xact_lock(25030201)`, which serializes scheduler mutations safely even across multiple backend instances.
- **How do you bill a tenant?**
  Strictly by scanning `vm_events` chronologically per VM (`VM_CREATED`/`VM_STARTED`/`AUTOSCALE_OUT` opens a Running period; `VM_STOPPED`/`VM_TERMINATED`/`AUTOSCALE_IN` closes it). Open periods bill up to `now`. Stopped time is ₹0.
- **How would this handle 800 students at once?**
  - **First failure point**: Render Free single container (512 MB RAM, sleeps after idle) + Neon Free cold start/connection limits (max 10 pool connections per instance).
  - **Solution**: Run multiple stateless API containers behind a load balancer (or serverless), put PgBouncer connection pooling in front of Postgres, add read replicas for dashboards/heatmaps, and cache static `/api/meta/*` on Vercel's CDN. Because the backend stores zero state in RAM/disk, horizontal scaling is trivial!

## 3. Practice Live Change (Evaluator Favourite)
If asked to change a parameter (e.g., billing rate from ₹3 to ₹4 per vCPU-hour or overcommit from 1.5 to 2.0):
1. Open `backend/src/config/systemParams.js`.
2. Edit the single value (e.g., `ratePerVcpuHour: 4.0`).
3. Commit & push to GitHub (`git add . && git commit -m "Update vCPU billing rate" && git push`).
4. Render auto-redeploys and picks up the new parameter everywhere (UI, billing, and `/api/meta/config`).
