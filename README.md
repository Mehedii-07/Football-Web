# BD United Arena — Tournament Management, Live Auction & Player Card Platform

**BD United Arena** is a full-stack football tournament SaaS platform built with **Angular 21**, **Tailwind CSS (Glassmorphism 9D Stadium UI)**, **Python FastAPI**, **SQLAlchemy**, **Alembic**, **WebSockets**, **WebRTC HD Live Voice**, **Pillow**, **ReportLab**, and **PostgreSQL (Neon)**.

---

## Cloud Deployment (Neon + Render + Vercel)

### 1. Database on Neon (Serverless PostgreSQL)
1. Create a project on [Neon](https://neon.tech) and copy your connection string (`postgresql://USER:PASSWORD@ep-xxx.neon.tech/neondb?sslmode=require`).
2. The backend automatically converts `postgres://` or `postgresql://` to `postgresql+psycopg://` (auto-adding `sslmode=require` for `neon.tech`) and enables `pool_pre_ping=True`, `pool_size=10`, `max_overflow=20`, and `pool_recycle=300` for zero-crash multi-user concurrency.
3. After deploying to Render (or running `python init_neon.py "<YOUR_NEON_DATABASE_URL>"` locally inside `backend/`), verify `GET https://<your-render-url>/health` returns `"database": "postgresql"` and `"table_count": 22` — Neon's **Tables** view (`neondb.public`) will then show all 22 tables.

### 2. Backend on Render
1. Push this repository to GitHub.
2. On [Render](https://render.com), click **New + → Blueprint** and select this repo (it reads [`render.yaml`](render.yaml)), or create a **Web Service** with:
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
3. Set Render Environment Variables:
   - `DATABASE_URL`: your Neon PostgreSQL URL (`?sslmode=require`)
   - `CORS_ORIGINS`: your Vercel URL, e.g. `https://bd-united-arena.vercel.app`
   - `CORS_ORIGIN_REGEX`: `https://.*\.vercel\.app`
   - `ADMIN_USERNAME`: `1234`
   - `ADMIN_PASSWORD`: `1234`
   - *(Optional for strict mobile NATs)* `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`
4. Copy your Render service URL (e.g. `https://bd-united-arena-api.onrender.com`).

### 3. Frontend on Vercel
1. On [Vercel](https://vercel.com), import this repo and set **Root Directory** to `frontend`.
2. Vercel reads [`frontend/vercel.json`](frontend/vercel.json) automatically.
3. Add Environment Variable in Vercel:
   - `BACKEND_URL`: `https://bd-united-arena-api.onrender.com` *(no trailing slash)*
4. Deploy! All REST calls, WebSocket live auction/match streams (`wss://`), and WebRTC audio call signaling connect cleanly to Render over HTTPS/WSS.

---

## Quick Start (Local Development)

### 1. Backend (FastAPI)

```powershell
cd "d:\BD United Arena\backend"
.\.venv\Scripts\python -m alembic upgrade head
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Angular)

```powershell
cd "d:\BD United Arena\frontend"
npx ng serve --port 4200
```

Open `http://localhost:4200` (Spectator access requires no login; Admin Login ID: `1234`, Password: `1234`).

---

## Running Backend Tests

```powershell
cd "d:\BD United Arena\backend"
.\.venv\Scripts\python -m pytest -v
```
