# dudahero-server

**Overview**
- **What:** Backend for Duda Hero (Express + TypeScript).

**Prerequisites**
- **Docker:** Install Docker Desktop (includes `docker compose`).

**Start services (with local Mongo)**
- **Command:** Use the local overlay to start `redis`, `mongo`, and the server together:

```bash
docker compose -f compose.yml -f compose.local.yml up --build
```

- **Detached:**

```bash
docker compose -f compose.yml -f compose.local.yml up -d --build
```

**Start services (use remote Mongo / default)**
- **Command:** Start services using the default [compose.yml](compose.yml) (uses MONGO_DB_URL from [.env](.env)):

```bash
docker compose up --build
```

**Environment**
- **File:** The project reads environment variables from [.env](.env). Key variables include `BACKEND_HOST`, `BACKEND_PORT`, and `MONGO_DB_URL`.
- **Redis:** Redis is not published on any host port in [compose.yml](compose.yml); only the server container reaches it, over the compose network. In production the deploy writes `REDIS_PASSWORD` to `.env` (the GitHub secret of that name if set, otherwise a random value per deploy) and Redis requires it. `CONFIG`, `SLAVEOF`/`REPLICAOF`, `MODULE` and `DEBUG` are disabled. Locally the password is optional, and [compose.local.yml](compose.local.yml) publishes Redis on `127.0.0.1:6379` only.
- **Telegram alerts (optional):** `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. When both are set, the owner gets a Telegram message each time a user sends a melody for review. In production they come from the GitHub secrets of the same names (see the deploy workflow).
- **Questions from the site (optional):** `POST /v1/questions` takes the "Ask a question" form (message, optional name and email) and posts it to the same Telegram chat. Replying to that Telegram message emails the reply to the visitor. This needs `TELEGRAM_WEBHOOK_SECRET` (any random string of A-Z, a-z, 0-9, `_`, `-`) and `BACKEND_PUBLIC_URL` (this server's public https address); the server registers the webhook with Telegram at start. Mail goes out over SMTP: `SMTP_HOST`, `SMTP_PORT` (465 by default), `SMTP_USER`, `SMTP_PASS`, and optionally `MAIL_FROM`. For Gmail use `smtp.gmail.com`, port 465, and an app password.

**Access & Logs**
- **Backend URL:** Based on your `.env` (example: `http://127.0.0.1:4000`).
- **View logs:**

```bash
docker compose logs -f dudahero_server
```

**Connect with MongoDB Compass**
- **URI:** `mongodb://localhost:27017`
- **Notes:** The local Mongo started by [compose.local.yml](compose.local.yml) exposes port `27017` and runs without authentication by default.

**Stop and remove containers & volumes**

```bash
docker compose -f compose.yml -f compose.local.yml down -v
```

**Troubleshooting**
- **Container health & logs:**

```bash
docker compose ps
docker compose logs mongo --tail=200
docker inspect --format='{{json .State.Health}}' dudahero_mongo
```

If a container is `unhealthy`, check the logs above and ensure ports/volumes are not in use by other processes.

---
