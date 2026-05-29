// ─── Auth Routes ──────────────────────────────────────────────────────────────
const express = require('express');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const { Pool } = require('pg');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
const JWT_SECRET  = process.env.JWT_SECRET  || 'mediasweep_super_secret_key_2024_change_me';
const JWT_EXPIRES = process.env.JWT_EXPIRES_IN || '7d';

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     process.env.DB_PORT     || 5432,
  database: process.env.DB_NAME     || 'mediasweep',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'yourpassword',
});

// ── POST /api/auth/login ───────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const { rows } = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: 'No account found with that email.' });
    }

    const user = rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES }
    );

    res.json({
      token,
      user: {
        id:              user.id,
        name:            user.name,
        email:           user.email,
        avatarInitials:  user.avatar_initials,
        avatarColor:     user.avatar_color,
        totalStorage:    Number(user.total_storage),
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

// ── GET /api/auth/me ───────────────────────────────────────────────────────────
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, email, avatar_initials, avatar_color, total_storage, created_at FROM users WHERE id = $1',
      [req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'User not found.' });

    const u = rows[0];
    res.json({
      id:             u.id,
      name:           u.name,
      email:          u.email,
      avatarInitials: u.avatar_initials,
      avatarColor:    u.avatar_color,
      totalStorage:   Number(u.total_storage),
      memberSince:    u.created_at,
    });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
});

// ── POST /api/auth/logout ──────────────────────────────────────────────────────
router.post('/logout', authMiddleware, (req, res) => {
  // JWT is stateless; client deletes token
  res.json({ message: 'Logged out successfully.' });
});

module.exports = router;
