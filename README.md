# NimbusLab — Mini IaaS Console

## 1. Project Overview

- **Project Name:** NimbusLab — Mini IaaS Console
- **Student Name:** `YOUR_FULL_NAME`
- **University Roll Number:** `YOUR_ROLL_NUMBER`
- **Section:** `YOUR_SECTION` (e.g., CSE 1 / CSE 2 / CSE 3 / CSE AIML / CSE DS)
- **Problem Chosen:** Problem 1 — NimbusLab
- **Summary (≤ 15 words):** Cloud-deployed mini IaaS console managing VM placement, lifecycle, live migration, isolation, and event-log billing.

---

## 2. System Parameters

All Problem 1 parameters live in **one config file**: [`backend/src/config/systemParams.js`](backend/src/config/systemParams.js).

| Parameter | Value |
|---|---|
| Physical hosts | `4` (`abes-node-01` to `abes-node-04`) |
| Each host capacity | `16` physical cores and `32 GB` RAM |
| CPU overcommit | `1.5×` (`24` vCPU per host; `96` vCPU total). **RAM is never overcommitted** (`128 GB` total) |
| Default placement policy | `Best-Fit` (admin can switch to `First-Fit` live) |
| Billing rate | `₹3.00` per vCPU-hour and `₹0.50` per GB-hour of RAM |
| OS image catalogue | `5` Linux images (Ubuntu 24.04 LTS, ABES Python & ML Lab, Debian 12, Rocky Linux 9, Alpine 3.20) |

---

## 3. Technical Architecture

![NimbusLab Architecture Diagram](docs/architecture-diagram.svg)

| Layer | Cloud Platform | Service Model | Why Chosen |
|---|---|---|---|
| **Frontend (UI)** | Vercel Hobby | **PaaS** (Managed Edge/CDN Hosting) | Instant HTTPS deploys from GitHub, zero-config SPA routing, global CDN for React static assets. |
| **Backend (API)** | Render Free Web Service | **PaaS** (Managed Container Runtime) | Runs stateless Node.js/Express REST API with automatic GitHub redeploys and built-in `GET /health` check. |
| **Database** | Neon Free (or Supabase Free) | **DBaaS / PaaS** (Managed PostgreSQL) | Persistent relational storage for hosts, VMs, tenants, immutable `vm_events` billing log, and heatmap metrics; supports `pg_advisory_xact_lock` transactions across concurrent requests. |
| **Optional AI Sizer** | Hugging Face Inference API | **SaaS / AI API** (Optional) | Converts plain-English workload descriptions into VM specs and OS images without a credit card (`HF_TOKEN`). |
| **Source Control & CI/CD** | GitHub (Public Repo) | **SaaS** | Version history, commit verification via `/health`, and automated preview/production builds. |

- **Deployment Model:** Public Cloud
- **Statelessness:** Zero application data is stored in server RAM, local disk, or browser storage (only the signed JWT session token lives in `localStorage`). Every restart/redeploy retains 100% of state in PostgreSQL.

> **Tip for submission form:** Open `docs/architecture-diagram.svg` in any browser and print/export as **PNG** or **PDF** before uploading to the form.

---

## 4. Proof of Zero Cost

| Service | Free Plan Used | Card Required? | Paid Plan Started? |
|---|---|---|---|
| Vercel Hobby | Free personal tier (~100 GB bandwidth/mo) | No | No |
| Render Free | Free web service (750 instance hrs/mo; sleeps after 15 min idle) | No | No |
| Neon Free (or Supabase Free) | Free Postgres tier (1 GB Neon / 500 MB Supabase) | No | No |
| Hugging Face Inference API (Optional) | Free card-free router tier | No | No |
| GitHub | Free public repository | No | No |

**Zero-cost confirmation:** I confirm that no credit or debit card was entered on any platform, no paid or pay-as-you-go plan was started, and this entire project runs on 100% free-tier services.

---

## 5. Scaling to 800 Users

If all **800 students** open and use NimbusLab simultaneously:

1. **What fails first:**
   - The single **Render Free** container (512 MB RAM, shared CPU, cold-start sleep) hits CPU/memory saturation and request timeouts.
   - **Neon Free** Postgres compute scales down when idle and hits connection limits quickly if every burst request opens raw connections.
   - Because scheduling uses `pg_advisory_xact_lock` to prevent double-booking, concurrent VM creations serialize safely rather than over-allocating RAM — latency rises instead of corrupting state.
2. **How elasticity handles it:**
   - **Frontend:** Vercel's global CDN already absorbs 800+ concurrent static asset loads effortlessly.
   - **Backend (horizontal auto-scaling):** Because the Express API is 100% stateless, an autoscaler can spin up multiple identical container instances (or serverless functions) behind a load balancer when CPU > 70%.
   - **Database:** Place **PgBouncer** transaction pooling in front of PostgreSQL, add a **read replica** for `GET /api/hosts`, `/api/events`, and heatmap queries, and cache public config (`/api/meta/*`) at the edge.

---

## 6. Setup and API

### Local Setup

```bash
# 1. Install dependencies for backend and frontend
npm run install:all

# 2. Configure backend environment variables
cp backend/.env.example backend/.env
# Fill in DATABASE_URL (Neon/Supabase Postgres), JWT_SECRET, and ROLL_NO

# 3. Start backend API (automatically creates schema & seeds demo data on first boot)
npm run dev:backend

# 4. In a second terminal, start frontend console
npm run dev:frontend

# 5. Run unit tests (placement, overcommit, billing intervals, consolidation, AI sizer)
npm test
```

### Environment Variables (Names Only — from `.env.example`)

**Backend (`backend/.env.example`):**
- `PORT`, `NODE_ENV`, `CORS_ORIGIN`, `ALLOW_VERCEL_PREVIEWS`
- `ROLL_NO`, `GIT_COMMIT`
- `DATABASE_URL`, `DATABASE_SSL`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `HF_TOKEN` (optional), `HF_MODEL` (optional)
- `DEMO_ADMIN_EMAIL` (optional), `DEMO_ADMIN_PASSWORD` (optional)

**Frontend (`frontend/.env.example`):**
- `VITE_API_URL`

### Evaluator Demo Accounts (Seeded Automatically)

| Role | Email | Password | Access |
|---|---|---|---|
| Admin | `admin@nimbuslab.abes.ac.in` | `Admin@1234` | All hosts, all tenants, policy switch, live migration, consolidation |
| Tenant (`CSE-2nd-Year-Lab`) | `cse@nimbuslab.abes.ac.in` | `Tenant@1234` | Isolated CSE VMs, bill, and ASG only |
| Tenant (`AIML-Project-Hub`) | `aiml@nimbuslab.abes.ac.in` | `Tenant@1234` | Isolated AIML VMs and bill only |

### REST API Endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Mandatory JSON check: `{ "roll_no", "problem": 1, "commit" }` |
| `POST` | `/api/auth/login` | Public | Sign in and obtain JWT |
| `POST` | `/api/auth/register` | Public | Self-service tenant signup |
| `GET` | `/api/auth/me` | Bearer | Current authenticated profile |
| `GET` | `/api/hosts` | Bearer | Physical, overcommitted virtual, used & free capacity for all 4 hosts |
| `PATCH` | `/api/hosts/:id/power` | Admin | Manually power on/off an empty physical host |
| `POST` | `/api/hosts/consolidate` | Admin | Bin-pack running VMs onto fewer hosts, power off empty hosts, report energy saved |
| `GET` | `/api/hosts/heatmap` | Bearer | Host CPU & RAM utilisation snapshots over time |
| `POST` | `/api/hosts/snapshot` | Admin | Record a new utilisation snapshot |
| `GET` | `/api/vms` | Bearer | List VMs (tenant-isolated; admin sees all) |
| `POST` | `/api/vms` | Bearer | Provision VM using active policy; returns exact rejection reason if no host fits |
| `GET` | `/api/vms/:id` | Bearer | Fetch single VM (tenant-isolated) |
| `PATCH` | `/api/vms/:id` | Bearer | Body `{ action }`: `start`, `stop`, `terminate`, `migrate` (admin + `targetHostId`), or `load` (`cpuLoadPct`) |
| `GET` | `/api/vms/:id/events` | Bearer | Lifecycle & migration audit log for a specific VM |
| `GET` | `/api/tenants` | Bearer | List tenants (admin sees all; tenant sees self) |
| `GET` | `/api/tenants/:id/bill` | Bearer | Event-log metered INR invoice with exact `Running` intervals |
| `GET` | `/api/policy` | Bearer | View active placement policy |
| `PATCH` | `/api/policy` | Admin | Switch placement policy between `best-fit` and `first-fit` |
| `GET` | `/api/autoscale-groups` | Bearer | List auto-scaling groups and avg CPU |
| `POST` | `/api/autoscale-groups` | Bearer | Create auto-scaling group from VM template |
| `POST` | `/api/autoscale-groups/:id/evaluate` | Bearer | Evaluate avg CPU thresholds and scale out/in |
| `POST` | `/api/autoscale-groups/:id/simulate-load` | Bearer | Set simulated CPU load across group & evaluate immediately |
| `DELETE` | `/api/autoscale-groups/:id` | Bearer | Delete auto-scaling group |
| `GET` | `/api/events` | Bearer | Filterable audit log (tenant-isolated) |
| `GET` | `/api/meta/config` | Public | Public snapshot of `systemParams.js` |
| `GET` | `/api/meta/images` | Public | OS image catalogue |
| `POST` | `/api/ai/recommend-vm` | Bearer | Optional AI bonus: plain-English request → VM spec & cost |

---

## 7. Important Links

- **Live Demo (Frontend):** `https://YOUR_VERCEL_URL.vercel.app`
- **Backend `/health` URL:** `https://YOUR_RENDER_URL.onrender.com/health`
- **GitHub Repository:** `https://github.com/YOUR_USERNAME/YOUR_REPO`
- **Demo Video (2–3 min):** `https://YOUR_UNLISTED_YOUTUBE_OR_DRIVE_LINK`

---

## 8. Declaration

I declare that this project is my own individual work completed within the 48-hour Cloud Hackathon 2026 window, and I can explain every file and make a live change during the viva.

- **AI tools used and what for:** `Antigravity (AI coding assistant) — used for initial architecture scaffolding, unit test boilerplate, UI styling, and documentation draft. All code, deployment setup, parameters, and demo flow were reviewed and tested by me.`
#   N i m b u s l a b P r o j e c t  
 