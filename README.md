<p align="center">
  <img src="https://img.shields.io/badge/🛡️-Perf--Patrol-10b981?style=for-the-badge&labelColor=0f172a" alt="Perf-Patrol" />
</p>

<h1 align="center">Perf-Patrol</h1>
<h3 align="center">Automated Web Performance Monitoring</h3>

<p align="center">
  <em>Open-source, self-hosted Google Lighthouse audit platform.<br/>Submit a URL → Queue the job → Follow the score over time.</em>
</p>

<p align="center">
  <a href="https://github.com/lekhanpro/perfpatrol/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/lekhanpro/perfpatrol/ci.yml?branch=main&style=flat-square&logo=github&label=CI" alt="CI" /></a>
  <a href="https://github.com/lekhanpro/perfpatrol/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="License" /></a>
  <a href="https://github.com/lekhanpro/perfpatrol/stargazers"><img src="https://img.shields.io/github/stars/lekhanpro/perfpatrol?style=flat-square&logo=github&color=yellow" alt="Stars" /></a>
  <a href="https://github.com/lekhanpro/perfpatrol/issues"><img src="https://img.shields.io/github/issues/lekhanpro/perfpatrol?style=flat-square&logo=github" alt="Issues" /></a>
  <img src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Docker-Ready-2496ed?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/PRs-Welcome-brightgreen?style=flat-square" alt="PRs Welcome" />
</p>

<p align="center">
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-features">Features</a> •
  <a href="#%EF%B8%8F-architecture">Architecture</a> •
  <a href="#-api">API</a> •
  <a href="#-configuration">Configuration</a> •
  <a href="#-contributing">Contributing</a>
</p>

---

## 🎯 What is Perf-Patrol?

**Perf-Patrol** is a self-hosted web performance monitor. Add a site, and it runs Google Lighthouse against it daily or weekly and keeps the scores, so you can see how performance changes over time.

```
Add a URL → Job queued in Redis → Worker runs Lighthouse → Result saved in PostgreSQL → Dashboard shows the trend
```

## ✨ Features

- **Lighthouse audits**: the performance category, run in headless Chrome. The full JSON report is stored with each audit.
- **Scheduled scans**: each project is audited again daily or weekly, or at once with **Scan now**.
- **Dashboard**: average score, the trend over the last 20 audits, recent activity, and the score history of each project.
- **Job queue**: BullMQ on Redis, with three attempts per audit, exponential backoff and a rate limit. Run more workers to audit more sites.
- **Password protected**: one shared password covers the dashboard and the API.
- **Safe targets**: audits cannot reach private networks, including through redirects, page content or DNS (see [Security](#-security)).

There are no user accounts, alerts or notifications yet; see the [roadmap](#%EF%B8%8F-roadmap).

---

## 🚀 Quick Start

### Option 1: Docker Compose

```bash
git clone https://github.com/lekhanpro/perfpatrol.git
cd perfpatrol
cp .env.example .env        # then set PERFPATROL_PASSWORD in .env
docker compose up -d --build
```

Open <http://localhost:3000> and sign in with any username and your password. The `migrate` service creates the database tables before the other services start.

Optional demo data (three projects, which are then audited on schedule like any other):

```bash
docker compose run --rm migrate npm run db:seed
```

PostgreSQL (`5432`) and Redis (`6379`) are published on `127.0.0.1` only.

### Option 2: Local development

Requires Node.js 22.19 or newer. `npm install` also downloads the Chrome build that Puppeteer uses; if your npm version blocks install scripts, run `npx puppeteer browsers install chrome`.

```bash
npm install
cp .env.example .env
docker compose up -d postgres redis   # or use your own, set in .env
npm run db:deploy                     # create the tables
npm run db:seed                       # optional demo data

npm run dev                           # terminal 1: web app
npm run worker:dev                    # terminal 2: worker
```

Docker Compose reads the whole file, so set `PERFPATROL_PASSWORD` even if you only start the databases. The `.env` file in the repository root is used by every package.

### Commands

| Command | Description |
|---------|-------------|
| `npm test` | Unit and API tests (in-process Postgres; no Redis or Chrome needed) |
| `npm run lint` | ESLint for the web app |
| `npm run typecheck` | TypeScript for all packages |
| `npm run build` / `npm start` | Build and serve the web app |
| `npm run worker:start` | Run the worker |
| `npm run db:migrate` | Create a migration after a schema change |

### Upgrading an existing database

Earlier versions had no committed migration. If your tables already exist (from `prisma db push` or your own migration), mark the first one as applied once, before you start the new version:

```bash
docker compose run --rm migrate npm exec -w packages/database -- prisma migrate resolve --applied 20261225000000_init
```

---

## 📡 API

Every request needs the password as HTTP Basic credentials. Errors are returned as `{"error": "..."}`.

### `POST /api/scan`

Queues an audit. The `Content-Type` must be `application/json`.

```bash
curl -u admin:YOUR_PASSWORD -X POST http://localhost:3000/api/scan \
  -H "Content-Type: application/json" \
  -d '{"projectId": "new", "url": "https://example.com", "name": "Example Site"}'
```

| Field | Required | Description |
|-------|----------|-------------|
| `projectId` | ✅ | An existing project ID, or `"new"` to create a project |
| `url` | for new projects | URL to audit. For an existing project, leave it out or send the project's own URL |
| `name` | ❌ | Name of the new project (default: the host name) |
| `frequency` | ❌ | `"daily"` (default) or `"weekly"`, for new projects |

```json
{
    "success": true,
    "message": "Scan queued",
    "auditId": "6e523952-c783-4f0b-ae30-62e7f672d4d7",
    "projectId": "77bd4f25-eefc-44d6-9c00-8e5260a0e6d5"
}
```

| Status | Meaning |
|--------|---------|
| `400` | Invalid field, unresolvable host, or a target that is not public |
| `401` | Missing or wrong password |
| `404` | Unknown project |
| `415` | `Content-Type` is not JSON |
| `503` | The queue is unavailable (nothing was saved), or no password is configured |

### `DELETE /api/projects/:id`

Deletes a project and all its audits. Returns `204`, or `404` if it does not exist.

---

## 🏗️ Architecture

```mermaid
graph TB
    subgraph Client["👤 Client Layer"]
        Browser["Browser / Dashboard"]
        API_Client["API Client / cURL"]
    end

    subgraph WebApp["🌐 Web App (Next.js)"]
        Dashboard["Dashboard UI<br/>React + Recharts"]
        API["REST API<br/>/api/scan, /api/projects"]
        ServerActions["Server Components<br/>Prisma Queries"]
    end

    subgraph Queue["📮 Message Queue"]
        Redis["Redis<br/>BullMQ"]
    end

    subgraph Workers["⚙️ Worker Pool (Scalable)"]
        Worker1["Worker 1"]
        Worker2["Worker 2"]
        WorkerN["Worker N..."]
    end

    subgraph Engine["🔬 Audit Engine"]
        Puppeteer["Puppeteer<br/>Headless Chrome"]
        Lighthouse["Google Lighthouse"]
    end

    subgraph Storage["💾 Data Layer"]
        Postgres["PostgreSQL<br/>Prisma ORM"]
    end

    Browser --> Dashboard
    API_Client --> API
    Dashboard --> ServerActions
    ServerActions --> Postgres
    API --> Redis
    Redis --> Worker1
    Redis --> Worker2
    Redis --> WorkerN
    Worker1 --> Puppeteer
    Worker2 --> Puppeteer
    Puppeteer --> Lighthouse
    Worker1 --> Postgres
    Worker2 --> Postgres
    Dashboard -.->|"Fetch Results"| Postgres

    style Client fill:#1e293b,stroke:#334155,color:#e2e8f0
    style WebApp fill:#0f172a,stroke:#10b981,color:#e2e8f0
    style Queue fill:#0f172a,stroke:#f59e0b,color:#e2e8f0
    style Workers fill:#0f172a,stroke:#3b82f6,color:#e2e8f0
    style Engine fill:#0f172a,stroke:#8b5cf6,color:#e2e8f0
    style Storage fill:#0f172a,stroke:#ef4444,color:#e2e8f0
```

```
apps/web            Next.js dashboard and API
packages/core       URL and address checks, queue contract
packages/database   Prisma schema, migrations, client, demo data
packages/worker     Queue consumer, schedule, Lighthouse runner, filtering proxy
docs                Project website (GitHub Pages)
```

Built with Next.js, React, Tailwind CSS, Recharts, BullMQ, Prisma, Puppeteer and Lighthouse.

---

## 🔧 Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | – | PostgreSQL connection string (set by Docker Compose) |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection string |
| `PERFPATROL_PASSWORD` | – | Password for the dashboard and API. Without it a production server answers `503`; `npm run dev` is open |
| `AUDIT_ALLOWED_PRIVATE_HOSTS` | – | Private hosts that may be audited anyway, such as `staging.internal,localhost:8080`. Set it for both the web app and the worker |
| `WORKER_CONCURRENCY` | `2` | Audits that one worker runs at the same time. Audits that share a machine slow each other down; use `1` for the steadiest scores |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_DURATION` | `5` / `60000` | Most audits started per period (ms) |
| `AUDIT_TIMEOUT` | `180000` | Longest an audit may take (ms) |
| `CHROME_NO_SANDBOX` | – | `1` turns Chrome's sandbox off, for hosts where it cannot start |

## 🔒 Security

- Use HTTPS (a reverse proxy) when the app is reachable from outside your machine: Basic credentials are not encrypted by themselves. There is no limit on password attempts, so choose a long password.
- Everyone with the password sees and can delete every project.
- Audit targets must resolve to public addresses. The worker's Chrome sends all traffic through a proxy in the worker that checks every connection, so redirects, embedded content and DNS rebinding are covered too. Because of the proxy, HTTP/3 is not used in audits.
- Each audit runs in its own process, without the database and Redis credentials in its environment.

Please report vulnerabilities as described in [SECURITY.md](SECURITY.md).

## 🚢 Deployment

The simplest way is Docker Compose on one server. The parts can also run separately with a shared `DATABASE_URL` and `REDIS_URL`:

- **Web app**: `apps/web/Dockerfile`, or any Next.js host. Set `PERFPATROL_PASSWORD`, and run `npm run db:deploy` against the database first.
- **Worker**: `packages/worker/Dockerfile`, with the repository root as build context. Chrome's sandbox needs the `SYS_ADMIN` capability; where the host does not offer it, set `CHROME_NO_SANDBOX=1`.

---

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## 🗺️ Roadmap

- [ ] 📧 Email/Slack notifications for failed audits
- [ ] 🔐 User accounts with separate projects
- [ ] 📄 PDF report generation and export
- [ ] 🔌 WebSocket real-time job status updates
- [ ] 🕷️ Multi-page crawl audit support
- [ ] 🖥️ CLI tool for triggering scans
- [ ] 📊 Accessibility, SEO, and Best Practices scoring
- [ ] 🔔 Configurable score threshold alerts

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

<p align="center">
  <strong>Built with ❤️ by <a href="https://github.com/lekhanpro">@lekhanpro</a></strong>
  <br/>
  <sub>If this project helped you, consider giving it a ⭐</sub>
</p>
