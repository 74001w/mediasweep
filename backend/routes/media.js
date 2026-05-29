// ─── Media Routes ─────────────────────────────────────────────────────────────
const express = require('express');
const { Pool } = require('pg');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);  // All media routes require login

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     process.env.DB_PORT     || 5432,
  database: process.env.DB_NAME     || 'mediasweep',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'yourpassword',
});

const uid = req => req.user.id;
const GB  = n => n * 1024 * 1024 * 1024;

// ── GET /api/media/dashboard ───────────────────────────────────────────────────
// Returns the full dashboard summary for the logged-in user
router.get('/dashboard', async (req, res) => {
  try {
    const userId = uid(req);

    // Total media stats
    const { rows: [stats] } = await pool.query(`
      SELECT
        COUNT(*)                                              AS total_files,
        COALESCE(SUM(file_size), 0)                         AS used_bytes,
        COALESCE(SUM(CASE WHEN is_duplicate   THEN file_size ELSE 0 END), 0) AS dup_bytes,
        COALESCE(SUM(CASE WHEN file_type='saved_video' OR file_type='recorded_video'
                          THEN file_size ELSE 0 END), 0)    AS video_bytes,
        COALESCE(SUM(CASE WHEN file_type='screenshot'  THEN file_size ELSE 0 END), 0) AS screenshot_bytes,
        COALESCE(SUM(CASE WHEN file_type='download'    THEN file_size ELSE 0 END), 0) AS download_bytes,
        COALESCE(SUM(CASE WHEN is_blurry              THEN file_size ELSE 0 END), 0) AS blurry_bytes,
        COUNT(CASE WHEN is_duplicate  THEN 1 END)           AS dup_count,
        COUNT(CASE WHEN file_type='saved_video' OR file_type='recorded_video' THEN 1 END) AS video_count,
        COUNT(CASE WHEN file_type='screenshot'  THEN 1 END) AS screenshot_count,
        COUNT(CASE WHEN file_type='download'    THEN 1 END) AS download_count,
        COUNT(CASE WHEN is_blurry              THEN 1 END)  AS blurry_count
      FROM media_files
      WHERE user_id = $1 AND is_deleted = FALSE
    `, [userId]);

    // User total storage capacity
    const { rows: [userRow] } = await pool.query(
      'SELECT total_storage FROM users WHERE id = $1', [userId]
    );

    // Total cleanup history
    const { rows: [history] } = await pool.query(`
      SELECT COALESCE(SUM(space_freed), 0) AS total_freed,
             COALESCE(SUM(files_deleted), 0) AS total_deleted
      FROM cleanup_history
      WHERE user_id = $1 AND undone = FALSE
    `, [userId]);

    const totalStorage = Number(userRow.total_storage);
    const usedBytes    = Number(stats.used_bytes);
    const freeable     = Number(stats.dup_bytes) + Number(stats.blurry_bytes);

    res.json({
      storage: {
        total:   totalStorage,
        used:    usedBytes,
        free:    totalStorage - usedBytes,
        percent: Math.min(100, Math.round((usedBytes / totalStorage) * 100)),
        freeable,
      },
      quickCleanup: [
        { key: 'duplicates',   label: 'Duplicates',   count: Number(stats.dup_count),         bytes: Number(stats.dup_bytes)        },
        { key: 'large-videos', label: 'Large Videos', count: Number(stats.video_count),        bytes: Number(stats.video_bytes)       },
        { key: 'screenshots',  label: 'Screenshots',  count: Number(stats.screenshot_count),   bytes: Number(stats.screenshot_bytes)  },
        { key: 'downloads',    label: 'Downloads',    count: Number(stats.download_count),     bytes: Number(stats.download_bytes)    },
        { key: 'blurry',       label: 'Blurry Photos',count: Number(stats.blurry_count),       bytes: Number(stats.blurry_bytes)      },
      ],
      lifetime: {
        totalFreed:   Number(history.total_freed),
        totalDeleted: Number(history.total_deleted),
      },
      totalFiles: Number(stats.total_files),
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard.' });
  }
});

// ── GET /api/media/by-age ──────────────────────────────────────────────────────
router.get('/by-age', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        CASE
          WHEN file_date >= NOW() - INTERVAL '30 days'  THEN 'under1month'
          WHEN file_date >= NOW() - INTERVAL '90 days'  THEN '1to3months'
          WHEN file_date >= NOW() - INTERVAL '180 days' THEN '3to6months'
          WHEN file_date >= NOW() - INTERVAL '365 days' THEN '6to12months'
          ELSE 'over1year'
        END AS age_group,
        COUNT(*)             AS count,
        SUM(file_size)       AS total_bytes
      FROM media_files
      WHERE user_id = $1 AND is_deleted = FALSE
      GROUP BY age_group
      ORDER BY MIN(file_date) DESC
    `, [uid(req)]);

    const labels = {
      under1month: 'Under 1 Month',
      '1to3months': '1–3 Months',
      '3to6months': '3–6 Months',
      '6to12months': '6–12 Months',
      over1year:   '1 Year+',
    };
    const order = ['under1month','1to3months','3to6months','6to12months','over1year'];

    const map = {};
    for (const r of rows) {
      map[r.age_group] = { count: Number(r.count), bytes: Number(r.total_bytes) };
    }

    res.json(order.map(k => ({
      key:   k,
      label: labels[k],
      count: (map[k] || {}).count || 0,
      bytes: (map[k] || {}).bytes || 0,
    })));
  } catch (err) {
    console.error('By-age error:', err);
    res.status(500).json({ error: 'Failed to load age groups.' });
  }
});

// ── GET /api/media/by-source ───────────────────────────────────────────────────
router.get('/by-source', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT source, file_type,
             COUNT(*)       AS count,
             SUM(file_size) AS total_bytes
      FROM media_files
      WHERE user_id = $1 AND is_deleted = FALSE
      GROUP BY source, file_type
    `, [uid(req)]);

    const labels = {
      camera:     'Camera Photos',
      screenshot: 'Screenshots',
      download:   'Downloads',
      recorded:   'Recorded Videos',
      saved:      'Saved Videos',
    };

    const map = {};
    for (const r of rows) {
      if (!map[r.source]) map[r.source] = { count: 0, bytes: 0 };
      map[r.source].count += Number(r.count);
      map[r.source].bytes += Number(r.total_bytes);
    }

    res.json(Object.keys(labels).map(k => ({
      key:   k,
      label: labels[k],
      count: (map[k] || {}).count || 0,
      bytes: (map[k] || {}).bytes || 0,
    })));
  } catch (err) {
    console.error('By-source error:', err);
    res.status(500).json({ error: 'Failed to load source groups.' });
  }
});

// ── GET /api/media/duplicates ──────────────────────────────────────────────────
router.get('/duplicates', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, filename, file_type, file_size, file_date,
             source, duplicate_group_id, is_best_in_group, thumbnail_color, tags
      FROM media_files
      WHERE user_id = $1 AND is_deleted = FALSE AND is_duplicate = TRUE
      ORDER BY duplicate_group_id, is_best_in_group DESC, file_size DESC
    `, [uid(req)]);

    // Group by duplicate_group_id
    const groups = {};
    for (const r of rows) {
      const g = r.duplicate_group_id;
      if (!groups[g]) groups[g] = [];
      groups[g].push(r);
    }

    const totalBytes = rows.reduce((s, r) => s + Number(r.file_size), 0);
    const keepBytes  = Object.values(groups).reduce((s, g) => s + Number(g[0].file_size), 0);

    res.json({
      groups:      Object.values(groups),
      totalCount:  rows.length,
      totalBytes,
      savingsBytes: totalBytes - keepBytes,
    });
  } catch (err) {
    console.error('Duplicates error:', err);
    res.status(500).json({ error: 'Failed to load duplicates.' });
  }
});

// ── GET /api/media/large-videos ────────────────────────────────────────────────
router.get('/large-videos', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, filename, file_type, file_size, file_date,
             source, thumbnail_color, tags, is_short_clip
      FROM media_files
      WHERE user_id = $1 AND is_deleted = FALSE
        AND (file_type = 'recorded_video' OR file_type = 'saved_video')
      ORDER BY file_size DESC
      LIMIT 100
    `, [uid(req)]);

    const totalBytes = rows.reduce((s, r) => s + Number(r.file_size), 0);
    res.json({ files: rows, totalCount: rows.length, totalBytes });
  } catch (err) {
    console.error('Large-videos error:', err);
    res.status(500).json({ error: 'Failed to load large videos.' });
  }
});

// ── GET /api/media/screenshots ─────────────────────────────────────────────────
router.get('/screenshots', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, filename, file_type, file_size, file_date,
             source, thumbnail_color, tags
      FROM media_files
      WHERE user_id = $1 AND is_deleted = FALSE AND file_type = 'screenshot'
      ORDER BY file_date DESC
      LIMIT 200
    `, [uid(req)]);

    const totalBytes = rows.reduce((s, r) => s + Number(r.file_size), 0);
    res.json({ files: rows, totalCount: rows.length, totalBytes });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load screenshots.' });
  }
});

// ── GET /api/media/downloads ───────────────────────────────────────────────────
router.get('/downloads', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, filename, file_type, file_size, file_date,
             source, thumbnail_color, tags
      FROM media_files
      WHERE user_id = $1 AND is_deleted = FALSE AND file_type = 'download'
      ORDER BY file_size DESC
      LIMIT 200
    `, [uid(req)]);

    const totalBytes = rows.reduce((s, r) => s + Number(r.file_size), 0);
    res.json({ files: rows, totalCount: rows.length, totalBytes });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load downloads.' });
  }
});

// ── GET /api/media/blurry ──────────────────────────────────────────────────────
router.get('/blurry', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, filename, file_type, file_size, file_date,
             source, thumbnail_color, tags
      FROM media_files
      WHERE user_id = $1 AND is_deleted = FALSE AND is_blurry = TRUE
      ORDER BY file_date DESC
    `, [uid(req)]);

    const totalBytes = rows.reduce((s, r) => s + Number(r.file_size), 0);
    res.json({ files: rows, totalCount: rows.length, totalBytes });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load blurry photos.' });
  }
});

// ── GET /api/media/search ──────────────────────────────────────────────────────
router.get('/search', async (req, res) => {
  try {
    const { q, source, dateRange, tags } = req.query;

    let conditions = ['user_id = $1', 'is_deleted = FALSE'];
    const params   = [uid(req)];
    let   p        = 2;

    if (q) {
      conditions.push(`filename ILIKE $${p++}`);
      params.push(`%${q}%`);
    }
    if (source) {
      conditions.push(`source = $${p++}`);
      params.push(source);
    }
    if (dateRange === 'week') {
      conditions.push(`file_date >= NOW() - INTERVAL '7 days'`);
    } else if (dateRange === 'month') {
      conditions.push(`file_date >= NOW() - INTERVAL '30 days'`);
    } else if (dateRange === 'year') {
      conditions.push(`file_date < NOW() - INTERVAL '365 days'`);
    }
    if (tags) {
      conditions.push(`tags && $${p++}::text[]`);
      params.push(`{${tags}}`);
    }

    const { rows } = await pool.query(`
      SELECT id, filename, file_type, file_size, file_date,
             source, thumbnail_color, tags, is_duplicate, is_blurry
      FROM media_files
      WHERE ${conditions.join(' AND ')}
      ORDER BY file_date DESC
      LIMIT 200
    `, params);

    res.json({ files: rows, totalCount: rows.length });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

// ── GET /api/media/:id ─────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT * FROM media_files WHERE id = $1 AND user_id = $2
    `, [req.params.id, uid(req)]);

    if (rows.length === 0) return res.status(404).json({ error: 'File not found.' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load file.' });
  }
});

// ── PUT /api/media/:id ─────────────────────────────────────────────────────────
// Update tags, description, or filename
router.put('/:id', async (req, res) => {
  const { filename, description, tags } = req.body;
  try {
    const updates = [];
    const params  = [];
    let   p       = 1;

    if (filename)    { updates.push(`filename    = $${p++}`);   params.push(filename);    }
    if (description !== undefined) {
                       updates.push(`description = $${p++}`);   params.push(description); }
    if (tags)        { updates.push(`tags        = $${p++}::text[]`); params.push(`{${tags.join(',')}}`); }

    if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update.' });

    params.push(req.params.id, uid(req));
    const { rows } = await pool.query(`
      UPDATE media_files SET ${updates.join(', ')}
      WHERE id = $${p++} AND user_id = $${p++}
      RETURNING *
    `, params);

    if (rows.length === 0) return res.status(404).json({ error: 'File not found.' });
    res.json(rows[0]);
  } catch (err) {
    console.error('Update error:', err);
    res.status(500).json({ error: 'Failed to update file.' });
  }
});

// ── DELETE /api/media/bulk ─────────────────────────────────────────────────────
// Soft-deletes a list of file IDs
router.delete('/bulk', async (req, res) => {
  const { ids } = req.body;
  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'No file IDs provided.' });
  }

  try {
    const userId = uid(req);

    // Get total size before deleting
    const { rows: sizeRows } = await pool.query(`
      SELECT SUM(file_size) AS total FROM media_files
      WHERE id = ANY($1::int[]) AND user_id = $2 AND is_deleted = FALSE
    `, [ids, userId]);

    const spaceFreed = Number(sizeRows[0].total || 0);

    // Soft delete
    const { rowCount } = await pool.query(`
      UPDATE media_files
      SET is_deleted = TRUE, deleted_at = NOW()
      WHERE id = ANY($1::int[]) AND user_id = $2
    `, [ids, userId]);

    // Record cleanup history
    await pool.query(`
      INSERT INTO cleanup_history (user_id, action_type, files_deleted, space_freed, file_ids)
      VALUES ($1, 'bulk_delete', $2, $3, $4::int[])
    `, [userId, rowCount, spaceFreed, `{${ids.join(',')}}`]);

    res.json({
      deleted:    rowCount,
      spaceFreed,
      message:    `${rowCount} files deleted. ${(spaceFreed / (1024*1024*1024)).toFixed(2)} GB freed.`,
    });
  } catch (err) {
    console.error('Bulk delete error:', err);
    res.status(500).json({ error: 'Failed to delete files.' });
  }
});

// ── POST /api/media/undo ───────────────────────────────────────────────────────
// Undo the last bulk delete
router.post('/undo', async (req, res) => {
  try {
    const userId = uid(req);

    // Get last un-undone cleanup action
    const { rows } = await pool.query(`
      SELECT * FROM cleanup_history
      WHERE user_id = $1 AND undone = FALSE
        AND action_type = 'bulk_delete'
        AND cleaned_at > NOW() - INTERVAL '30 seconds'
      ORDER BY cleaned_at DESC
      LIMIT 1
    `, [userId]);

    if (rows.length === 0) {
      return res.status(400).json({ error: 'No recent deletion to undo (window expired).' });
    }

    const record = rows[0];
    const ids    = record.file_ids;

    // Restore files
    await pool.query(`
      UPDATE media_files
      SET is_deleted = FALSE, deleted_at = NULL
      WHERE id = ANY($1::int[]) AND user_id = $2
    `, [ids, userId]);

    // Mark as undone
    await pool.query(`
      UPDATE cleanup_history SET undone = TRUE, undone_at = NOW() WHERE id = $1
    `, [record.id]);

    res.json({
      restored: ids.length,
      message:  `${ids.length} files restored successfully.`,
    });
  } catch (err) {
    console.error('Undo error:', err);
    res.status(500).json({ error: 'Failed to undo deletion.' });
  }
});

// ── DELETE /api/media/:id ──────────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      UPDATE media_files
      SET is_deleted = TRUE, deleted_at = NOW()
      WHERE id = $1 AND user_id = $2
      RETURNING file_size
    `, [req.params.id, uid(req)]);

    if (rows.length === 0) return res.status(404).json({ error: 'File not found.' });

    await pool.query(`
      INSERT INTO cleanup_history (user_id, action_type, files_deleted, space_freed, file_ids)
      VALUES ($1, 'single_delete', 1, $2, $3::int[])
    `, [uid(req), rows[0].file_size, `{${req.params.id}}`]);

    res.json({ deleted: true, spaceFreed: Number(rows[0].file_size) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete file.' });
  }
});

module.exports = router;
