# 📱 MediaSweep — Setup Guide

A mobile-first web app that helps users clean, organize, and reclaim storage by
grouping photos & videos by age, source, and duplicates.

---

## ✅ Quick Summary

| Layer      | Technology                          |
|------------|-------------------------------------|
| Frontend   | HTML + CSS + JavaScript (Vanilla SPA) |
| Backend    | Node.js + Express.js                |
| Database   | PostgreSQL                          |
| Auth       | JWT (JSON Web Tokens)               |
| Port       | `http://localhost:3000`             |

**Two demo accounts are pre-loaded:**

| User              | Email            | Password | Device     |
|-------------------|------------------|----------|------------|
| Alex Johnson      | alex@demo.com    | demo123  | 128 GB     |
| Sam Rivera        | sam@demo.com     | demo456  |  64 GB     |

> **Note:** The app also works in "Demo Mode" (no database needed). If the
> backend is not running, the login screen still works with the demo credentials
> and shows simulated data.

---

## 🗂 Project Structure

```
mediasweep/
├── backend/
│   ├── db/
│   │   ├── schema.sql        ← Run first: creates all tables
│   │   └── seed.js           ← Run second: loads demo users & media
│   ├── middleware/
│   │   └── authMiddleware.js ← JWT verification
│   ├── routes/
│   │   ├── auth.js           ← Login / logout / me
│   │   ├── media.js          ← All media endpoints
│   │   └── cleanup.js        ← Albums, cleanup history
│   ├── .env.example          ← Copy → .env and fill in values
│   ├── package.json
│   └── server.js             ← Main server entry point
└── frontend/
    ├── css/
    │   └── styles.css
    ├── js/
    │   └── app.js
    └── index.html            ← Entire SPA lives here
```

---

## 🛠 Part 1 — Open the Project in VSCode

### Step 1 — Copy files to your folder

Copy the entire `mediasweep/` folder into:
```
/Users/rob/pursuit-2.0/Builder-Sandbox/wk-9/mediasweep/
```

### Step 2 — Open in VSCode

```bash
# In your terminal:
cd /Users/rob/pursuit-2.0/Builder-Sandbox/wk-9
code mediasweep
```

Or: Open VSCode → File → Open Folder → select `mediasweep`

You will see the full project tree in the VSCode sidebar.

---

## 🐘 Part 2 — Set Up PostgreSQL

> Skip to Part 4 if you just want to run the app without a database.
> Demo Mode works without PostgreSQL.

### Step 3 — Install PostgreSQL (if not already installed)

**macOS (recommended):**
```bash
brew install postgresql@15
brew services start postgresql@15
```

Or download the installer from: https://www.postgresql.org/download/macosx/

**Check it's running:**
```bash
psql --version
# Should print: psql (PostgreSQL) 15.x
```

### Step 4 — Create the database

```bash
# Open PostgreSQL shell
psql -U postgres

# Inside psql, create the database:
CREATE DATABASE mediasweep;

# Confirm it was created:
\l

# Exit psql:
\q
```

### Step 5 — Run the schema (creates tables)

In your terminal, from inside the `mediasweep/backend/` folder:

```bash
psql -U postgres -d mediasweep -f db/schema.sql
```

You should see: `Schema created successfully`

---

## ⚙️ Part 3 — Configure the Backend

### Step 6 — Create your .env file

In the `backend/` folder, copy the example file:

```bash
# From inside mediasweep/backend/
cp .env.example .env
```

Open `.env` in VSCode and fill in your PostgreSQL password:

```
PORT=3000
NODE_ENV=development

DB_HOST=localhost
DB_PORT=5432
DB_NAME=mediasweep
DB_USER=postgres
DB_PASSWORD=YOUR_POSTGRES_PASSWORD_HERE

JWT_SECRET=mediasweep_super_secret_key_2024_change_me
JWT_EXPIRES_IN=7d
```

> If you installed PostgreSQL with Homebrew on Mac, the default user is your
> Mac username (not "postgres"). Try: `DB_USER=your_mac_username` and leave
> `DB_PASSWORD` blank if it has no password.

### Step 7 — Install Node.js packages

In VSCode, open the integrated terminal:
`View → Terminal` (or press Ctrl + `)

```bash
# Navigate into the backend folder
cd backend

# Install all dependencies
npm install
```

This installs: express, pg, bcryptjs, jsonwebtoken, cors, dotenv, nodemon.

### Step 8 — Seed the database (load demo data)

```bash
# Still in the backend/ folder:
node db/seed.js
```

You should see output like:
```
✅ MediaSweep database seeded successfully!
──────────────────────────────────────────────────
  Alex Johnson         1807 files  ~98.4 GB
  Sam Rivera            833 files  ~44.7 GB
──────────────────────────────────────────────────

🔑 Demo Credentials:
   alex@demo.com  /  demo123  (Heavy user — 128 GB device)
   sam@demo.com   /  demo456  (Casual user — 64 GB device)
```

---

## 🚀 Part 4 — Run the App

### Step 9 — Start the backend server

```bash
# From inside mediasweep/backend/
npm run dev
```

You should see:
```
✅  MediaSweep running → http://localhost:3000
    API health        → http://localhost:3000/api/health
```

### Step 10 — Open the app in your browser

Open: **http://localhost:3000**

The frontend is automatically served by the backend from the `frontend/` folder.

---

## 🎮 How to Demo the App

### Option A — Demo Login Cards (easiest)
On the login screen, click either:
- **Alex Johnson** (Heavy User) — 128 GB device, nearly full, lots to clean
- **Sam Rivera** (Casual User) — 64 GB device, 70% used, some cleanup needed

### Option B — Manual Login Form
Fill in the email and password manually using the credentials above.

### What to show in a demo:

1. **Login** → Click "Alex Johnson" card
2. **Scanning** → Watch the animated scan progress
3. **Dashboard** → See storage bar, quick cleanup list, media by age
4. **Duplicates** → Click "Review" on Duplicates → see photo grid
5. **Select & Delete** → Long-press or tap photos → tap "Delete"
6. **Success Screen** → See GB freed, undo option
7. **Search** → Apply filters by source or date range
8. **Albums** → See organized albums including locked Vault
9. **Secure Folder** → Tap Vault → enter passcode `1234`
10. **Profile** → See lifetime savings counter, dark mode toggle
11. **Logout** → Try second user Sam Rivera to compare

---

## 🔧 Development Tips (VSCode)

### Recommended VSCode Extensions
Install these from the Extensions panel (`Cmd+Shift+X`):

| Extension                          | Why                                    |
|------------------------------------|----------------------------------------|
| ESLint                             | Catch JS errors as you type            |
| Prettier - Code formatter          | Auto-format on save                    |
| REST Client                        | Test API endpoints in VSCode           |
| SQLTools + SQLTools PostgreSQL     | Browse your database in VSCode         |
| Live Server                        | Preview frontend without backend       |

### Run backend in dev mode (auto-restart on save)
```bash
cd backend
npm run dev
```

### Test API endpoints directly
Create a file `test.http` in the backend folder:
```http
### Health check
GET http://localhost:3000/api/health

### Login as Alex
POST http://localhost:3000/api/auth/login
Content-Type: application/json

{
  "email": "alex@demo.com",
  "password": "demo123"
}

### Dashboard (replace TOKEN with value from login response)
GET http://localhost:3000/api/media/dashboard
Authorization: Bearer TOKEN
```

---

## 🗺 API Endpoints Reference

| Method | Endpoint                   | Description                          |
|--------|----------------------------|--------------------------------------|
| POST   | /api/auth/login            | Login → returns JWT token            |
| GET    | /api/auth/me               | Get current user                     |
| POST   | /api/auth/logout           | Logout                               |
| GET    | /api/media/dashboard       | Storage stats + cleanup summary      |
| GET    | /api/media/by-age          | Media grouped by age bucket          |
| GET    | /api/media/by-source       | Media grouped by source              |
| GET    | /api/media/duplicates      | Duplicate photo groups               |
| GET    | /api/media/large-videos    | All videos sorted by size            |
| GET    | /api/media/screenshots     | All screenshots                      |
| GET    | /api/media/downloads       | All downloads                        |
| GET    | /api/media/blurry          | Blurry photos                        |
| GET    | /api/media/search?q=…      | Search with filters                  |
| PUT    | /api/media/:id             | Update tags / description            |
| DELETE | /api/media/:id             | Soft-delete single file              |
| DELETE | /api/media/bulk            | Soft-delete multiple files (body: ids) |
| POST   | /api/media/undo            | Undo last delete (30 sec window)     |
| GET    | /api/cleanup/history       | Cleanup session history              |
| GET    | /api/cleanup/stats         | Lifetime savings stats               |
| GET    | /api/cleanup/albums        | User's albums                        |
| POST   | /api/cleanup/albums        | Create new album                     |
| DELETE | /api/cleanup/albums/:id    | Delete album                         |

---

## ❗ Troubleshooting

### "Cannot connect to database"
- Make sure PostgreSQL is running: `brew services start postgresql@15`
- Check your `.env` credentials match your PostgreSQL setup
- Try: `psql -U postgres -d mediasweep -c "SELECT 1;"` to test connection

### "Port 3000 already in use"
```bash
# Find what's using port 3000
lsof -ti:3000

# Kill it
kill -9 $(lsof -ti:3000)
```

### App shows no data (blank dashboard)
- The app works in Demo Mode without a database
- Check browser console (F12) for error messages
- Make sure backend is running at http://localhost:3000/api/health

### Demo Mode vs Full Mode
- **Demo Mode**: Backend not running → simulated data → no real DB operations
- **Full Mode**: Backend running + DB seeded → real CRUD with PostgreSQL

---

## 📱 Mobile Preview

To test on your phone on the same Wi-Fi network:

1. Find your Mac's local IP:
   ```bash
   ipconfig getifaddr en0
   # e.g. 192.168.1.42
   ```

2. On your phone, go to: `http://192.168.1.42:3000`

The app is fully mobile-responsive and works on iOS Safari and Android Chrome.

---

## 🏗 Built for Pursuit 2.0 — Week 9
- **Project**: MediaSweep MVP
- **Stack**: HTML/CSS/JS + Node.js + Express + PostgreSQL
- **Focus**: Data-driven app with UX/UI, backend API, and systematic testing
