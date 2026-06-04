# 🎙 Psychometric Voice Mapping Chatbot — Complete Setup Guide

---

## 1. Complete Folder Structure

After full setup, your project will look exactly like this.
Every file is listed with a one-line explanation.

```
psychometric-voice-bot/                  ← root of the monorepo
│
├── README.md                            ← this file
│
├── backend/                             ← Python / FastAPI service
│   │
│   ├── .env                             ← 🔑 YOUR SECRETS (never commit)
│   ├── .env.example                     ← safe template to commit
│   ├── .gitignore                       ← ignores venv/, .env, *.db
│   ├── requirements.txt                 ← all Python packages pinned
│   │
│   ├── venv/                            ← Python virtual environment
│   │   └── ...                          ← auto-created, never edit manually
│   │
│   ├── voice_analytics.db               ← SQLite DB (auto-created on first run)
│   │
│   └── app/                             ← Python package (the FastAPI app)
│       ├── __init__.py                  ← marks folder as a package
│       ├── main.py                      ← FastAPI app factory + CORS + startup
│       ├── database.py                  ← SQLAlchemy engine, ORM model, get_db()
│       ├── schemas.py                   ← Pydantic request/response contracts
│       └── router.py                    ← POST /api/voice-analytics/analyze
│
└── frontend/                            ← React / Vite / TypeScript app
    │
    ├── .env.local                       ← 🔑 frontend secrets (never commit)
    ├── .env.example                     ← safe template to commit
    ├── .gitignore                       ← ignores node_modules/, dist/, .env.local
    ├── index.html                       ← Vite HTML entry point
    ├── package.json                     ← npm scripts + dependencies
    ├── tsconfig.json                    ← TypeScript compiler config
    ├── vite.config.ts                   ← Vite bundler config + dev proxy
    │
    ├── node_modules/                    ← npm packages (auto-created, never edit)
    │   └── ...
    │
    └── src/                             ← all source code lives here
        │
        ├── main.tsx                     ← React root + demo host app
        │
        ├── hooks/
        │   └── useSpeechEngine.ts       ← STT + TTS custom hook (Web Speech API)
        │
        └── components/
            └── CareerVoicePortal/       ← the self-contained widget
                ├── index.tsx            ← FAB + chat window + state machine
                └── styles.css           ← isolated CSS (prefixed .career-portal-*)
```

---

## 2. Prerequisites — Install These First

### 2a. Python 3.11 or newer

Check if you already have it:
```bash
python3 --version
# Should print: Python 3.11.x  or  3.12.x
```

If not installed:
- **Windows**: Download from https://www.python.org/downloads/
  Check ✅ "Add Python to PATH" during install.
- **macOS**: `brew install python@3.12`
- **Ubuntu/Debian**: `sudo apt install python3.12 python3.12-venv python3-pip`

---

### 2b. Node.js 18 or newer

Check if you already have it:
```bash
node --version     # Should print v18.x or v20.x or v22.x
npm --version      # Should print 9.x or 10.x
```

If not installed:
- **All platforms**: Download the LTS installer from https://nodejs.org/
- **macOS**: `brew install node`
- **Ubuntu/Debian**:
  ```bash
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt install -y nodejs
  ```

---

### 2c. A Groq API Key (free)

1. Go to https://console.groq.com/keys
2. Sign up / log in (free tier is sufficient)
3. Click **"Create API Key"**
4. Copy the key — it starts with `gsk_...`
5. You will paste it into `backend/.env` in Step 4 below

---

## 3. Create the Folder Structure

Open a terminal and run these commands once:

```bash
mkdir -p psychometric-voice-bot/backend/app
mkdir -p psychometric-voice-bot/frontend/src/hooks
mkdir -p psychometric-voice-bot/frontend/src/components/CareerVoicePortal
```

Then place each file at the exact path shown in the tree above.

---

## 4. Configure Environment Variables

### Backend — create `backend/.env`

```bash
cd psychometric-voice-bot/backend
cp .env.example .env
```

Open `backend/.env` in any text editor and paste your real key:

```env
GROQ_API_KEY=gsk_PASTE_YOUR_REAL_KEY_HERE
```

This is the **only** place your key lives. `main.py` loads it automatically at startup via `python-dotenv`.

---

### Frontend — create `frontend/.env.local`

```bash
cd psychometric-voice-bot/frontend
cp .env.example .env.local
```

The default is already correct for local development — no changes needed:

```env
VITE_API_BASE_URL=http://localhost:8000
```

---

## 5. Install Backend Dependencies

```bash
cd psychometric-voice-bot/backend

# Create a sandboxed Python environment
python3 -m venv venv

# Activate it
source venv/bin/activate          # macOS / Linux
# venv\Scripts\activate.bat       # Windows Command Prompt
# venv\Scripts\Activate.ps1       # Windows PowerShell

# Your terminal prompt now shows (venv) — this means it worked

# Install all packages from the pinned list
pip install -r requirements.txt
```

Packages installed:

| Package           | Version  | What it does                          |
|-------------------|----------|---------------------------------------|
| fastapi           | 0.115.5  | Web framework                         |
| uvicorn[standard] | 0.32.1   | ASGI server that runs FastAPI         |
| groq              | ≥0.13.0  | Official Groq SDK → Llama 3.3 70B     |
| sqlalchemy        | 2.0.36   | ORM + SQLite database layer           |
| pydantic          | 2.10.3   | Request/response validation           |
| python-dotenv     | 1.0.1    | Reads GROQ_API_KEY from .env file     |

---

## 6. Install Frontend Dependencies

Open a **new terminal tab** (keep the backend tab open):

```bash
cd psychometric-voice-bot/frontend

npm install
```

Takes 30–60 seconds. Installs React, Vite, TypeScript, and their type definitions into `node_modules/`.

---

## 7. Run the Application

You need **two terminals open at the same time**.

### Terminal 1 — Backend

```bash
cd psychometric-voice-bot/backend
source venv/bin/activate          # macOS/Linux
# venv\Scripts\activate.bat       # Windows

uvicorn app.main:app --reload --port 8000
```

Expected output:
```
INFO:     Initialising database tables…
INFO:     Database ready.
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
```

Verify at http://localhost:8000/health → `{"status":"ok"}`
API docs at http://localhost:8000/docs

---

### Terminal 2 — Frontend

```bash
cd psychometric-voice-bot/frontend
npm run dev
```

Expected output:
```
  VITE v5.x  ready in ~400ms
  ➜  Local:   http://localhost:5173/
```

Open **http://localhost:5173** in **Chrome or Edge** (Firefox does not support the Web Speech API).

---

## 8. How to Use

1. Click the **purple mic FAB** pinned to the bottom-right corner
2. Arjun greets you with an opening question (spoken aloud)
3. Click the **mic button** → speak your answer → click **Stop** → click **Send**
4. Repeat for up to 4 turns
5. Arjun closes with a warm message; the green **✓ Assessment Finished** badge appears
6. Hidden psychometric data is silently saved to `backend/voice_analytics.db`

> First visit: Chrome shows a mic permission popup — click **Allow**.

---

## 9. Common Errors and Fixes

**`groq.GroqError: api_key must be set`**
→ `backend/.env` is missing or the key is still the placeholder. Open the file and paste your real `gsk_...` key.

**Mic not working / no speech recognition**
→ Use Chrome or Edge. Firefox is not supported. The page must load from `http://localhost`, not a file path.

**`uvicorn: command not found`**
→ The virtual environment is not activated. Run `source venv/bin/activate` first.

**CORS error in browser console**
→ Confirm the backend is running on port 8000 and `VITE_API_BASE_URL` in `frontend/.env.local` matches.

**Port 8000 already in use**
```bash
lsof -i :8000        # macOS/Linux — find the PID
kill -9 <PID>
```

---

## 10. Viewing Stored Data

```bash
cd psychometric-voice-bot/backend
sqlite3 voice_analytics.db

sqlite> .headers on
sqlite> .mode column
sqlite> SELECT id, session_id, timestamp FROM voice_analysis_reports;
sqlite> SELECT skills_classification FROM voice_analysis_reports LIMIT 1;
sqlite> .quit
```

Or use [DB Browser for SQLite](https://sqlitebrowser.org/) (free GUI, all platforms).

---

## 11. Security Checklist

- [ ] `backend/.env` is listed in `backend/.gitignore` — confirmed never committed
- [ ] `frontend/.env.local` is listed in `frontend/.gitignore` — confirmed never committed  
- [ ] API response only ever contains `analysis_completed` and `next_question` — verified
- [ ] For production: change `allow_origins=["*"]` in `main.py` to your real domain
- [ ] For production: serve over HTTPS (browser mic requires it on non-localhost)
