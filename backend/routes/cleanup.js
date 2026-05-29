// ─── Cleanup & Albums Routes ───────────────────────────────────────────────────
const express = require('express');
const { Pool } = require('pg');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     process.env.DB_PORT     || 5432,
  database: process.env.DB_NAME     || 'mediasweep',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'yourpassword',
});

const uid = req => req.user.id;

// ── GET /api/cleanup/history ───────────────────────────────────────────────────
router.get('/history', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, action_type, files_deleted, space_freed, cleaned_at, undone
      FROM cleanup_history
      WHERE user_id = $1
      ORDER BY cleaned_at DESC
      LIMIT 20
    `, [uid(req)]);

    res.json({ history: rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load cleanup history.' });
  }
});

// ── GET /api/cleanup/stats ─────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const { rows: [stats] } = await pool.query(`
      SELECT
        COUNT(*)                                    AS total_sessions,
        COALESCE(SUM(files_deleted), 0)            AS total_files,
        COALESCE(SUM(space_freed),   0)            AS total_bytes
      FROM cleanup_history
      WHERE user_id = $1 AND undone = FALSE
    `, [uid(req)]);

    res.json({
      totalSessions: Number(stats.total_sessions),
      totalFiles:    Number(stats.total_files),
      totalBytes:    Number(stats.total_bytes),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load stats.' });
  }
});

// ── GET /api/cleanup/albums ────────────────────────────────────────────────────
router.get('/albums', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT a.id, a.name, a.description, a.is_secure, a.cover_color, a.created_at,
             COUNT(am.media_id) AS file_count
      FROM albums a
      LEFT JOIN album_media am ON am.album_id = a.id
      WHERE a.user_id = $1
      GROUP BY a.id
      ORDER BY a.created_at DESC
    `, [uid(req)]);

    res.json({ albums: rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load albums.' });
  }
});

// ── POST /api/cleanup/albums ───────────────────────────────────────────────────
router.post('/albums', async (req, res) => {
  const { name, description, isSecure } = req.body;
  if (!name) return res.status(400).json({ error: 'Album name is required.' });

  try {
    const { rows } = await pool.query(`
      INSERT INTO albums (user_id, name, description, is_secure)
      VALUES ($1, $2, $3, $4) RETURNING *
    `, [uid(req), name, description || null, isSecure || false]);

    res.status(201).json({ album: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create album.' });
  }
});

// ── DELETE /api/cleanup/albums/:id ────────────────────────────────────────────
router.delete('/albums/:id', async (req, res) => {
  try {
    await pool.query(`DELETE FROM albums WHERE id = $1 AND user_id = $2`,
      [req.params.id, uid(req)]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete album.' });
  }
});

module.exports = router;
