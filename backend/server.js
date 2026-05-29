// ─── MediaSweep API Server ─────────────────────────────────────────────────────
require('dotenv').config();

const express = require('express');
const cors    = require('cors');
const path    = require('path');

const authRoutes    = require('./routes/auth');
const mediaRoutes   = require('./routes/media');
const cleanupRoutes = require('./routes/cleanup');

const app = express();

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5500',
    'http://127.0.0.1:5500',
    'http://localhost:5501',
    'http://127.0.0.1:5501',
  ],
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));

// ── Serve frontend static files ───────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../frontend')));

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/auth',    authRoutes);
app.use('/api/media',   mediaRoutes);
app.use('/api/cleanup', cleanupRoutes);

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'MediaSweep', version: '1.0.0' });
});

// ── Catch-all: serve frontend SPA ─────────────────────────────────────────────
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// ── Start server ──────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n✅  MediaSweep running → http://localhost:${PORT}`);
  console.log(`    API health        → http://localhost:${PORT}/api/health`);
  console.log(`\n    Demo logins:`);
  console.log(`      alex@demo.com  /  demo123  (128 GB device)`);
  console.log(`      sam@demo.com   /  demo456  ( 64 GB device)\n`);
});
