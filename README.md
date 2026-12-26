# BD United Arena — Tournament Management, Live Auction & Player Card Platform

**BD United Arena** is a full-stack football tournament SaaS platform built with **Angular 21**, **Tailwind CSS (Glassmorphism 9D Stadium UI)**, **Python FastAPI**, **SQLAlchemy**, **Alembic**, **WebSockets**, **WebRTC HD Live Voice**, **Pillow**, **ReportLab**, and **PostgreSQL (Neon)**.

---

## Cloud Deployment (Neon + Render + Vercel)

### 1. Database on PostgreSQL (pgAdmin Local OR Neon Cloud)
1. **Local pgAdmin (PostgreSQL 18 on your PC):**
   ```powershell
   cd "d:\BD United Arena\backend"
   .\.venv\Scripts\python setup_postgres.py --password "YOUR_PGADMIN_POSTGRES_PASSWORD"
   ```
   This creates the `football_arena` database in pgAdmin if missing, saves `DATABASE_URL` into `backend/.env`, runs all Alembic migrations (`23` tables including `media_assets` for persistent images/cards), and initializes Admin (`1234` / `1234`).
2. **Cloud Neon PostgreSQL + Render:**
   - Copy your Neon connection string (`postgresql://USER:PASSWORD@ep-xxx.neon.tech/neondb?sslmode=require`) and paste it into Render's `DATABASE_URL` environment variable (do **not** omit `DATABASE_URL`, otherwise Render falls back to temporary SQLite).
   - Or initialize Neon directly from your PC:
     ```powershell
     cd "d:\BD United Arena\backend"
     .\.venv\Scripts\python init_neon.py "PASTE_YOUR_NEON_URL_HERE"
     ```
   - Verify `GET https://<your-render-url>/health` returns `"database": "postgresql"`, `"is_persistent_postgres": true`, and `"table_count": 24` (`23` app tables + `alembic_version`). All uploaded player photos and custom imported player cards are also stored in PostgreSQL `media_assets` so they survive Render restarts.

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
