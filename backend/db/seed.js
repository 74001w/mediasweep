// ─── MediaSweep Database Seeder ────────────────────────────────────────────────
// Generates two demo users with realistic media data
// Run: node db/seed.js

require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     process.env.DB_PORT     || 5432,
  database: process.env.DB_NAME     || 'mediasweep',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'yourpassword',
});

// ── Utility helpers ────────────────────────────────────────────────────────────
const rand = (min, max) => Math.floor(Math.random() * (max - min)) + min;
const choice = arr => arr[rand(0, arr.length - 1)];
const MB = n => Math.round(n * 1024 * 1024);
const GB = n => Math.round(n * 1024 * 1024 * 1024);

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

const PHOTO_NAMES = [
  'IMG','DSC','PHOTO','PXL','CAM','SNAP','SHOT','DCIM',
  'Screenshot','image','download','vid','VID','MOV','MP4'
];

function genFilename(type) {
  const prefix = choice(PHOTO_NAMES);
  const num    = String(rand(1000, 99999)).padStart(5, '0');
  const ext    = type.includes('video') ? choice(['.mp4','.mov','.avi']) : choice(['.jpg','.jpeg','.png','.heic']);
  return `${prefix}_${num}${ext}`;
}

const THUMBNAIL_COLORS = [
  '#94A3B8','#CBD5E1','#FCA5A5','#86EFAC','#93C5FD','#C4B5FD',
  '#FDE68A','#F9A8D4','#6EE7B7','#7DD3FC','#A5B4FC','#D8B4FE',
  '#FCD34D','#FB923C','#4ADE80','#60A5FA','#818CF8','#E879F9',
];

const ALL_TAGS = ['Work','Personal','Travel','Family','Receipts','Memories','Favorites','School','Events','Food'];

// ── Media generation ────────────────────────────────────────────────────────────
function generateMedia(userId, profile) {
  const rows = [];

  // ─ Camera Photos ──────────────────────────────────────────
  for (let i = 0; i < profile.cameraPhotos; i++) {
    rows.push({
      user_id:    userId,
      filename:   genFilename('photo'),
      file_type:  'photo',
      file_size:  rand(MB(1), MB(12)),
      file_date:  daysAgo(rand(0, 730)),
      source:     'camera',
      is_blurry:  Math.random() < 0.06,
      thumbnail_color: choice(THUMBNAIL_COLORS),
      tags:       Math.random() < 0.2 ? [choice(ALL_TAGS)] : [],
    });
  }

  // ─ Screenshots ────────────────────────────────────────────
  for (let i = 0; i < profile.screenshots; i++) {
    rows.push({
      user_id:    userId,
      filename:   `Screenshot_${rand(20230101,20241231)}_${rand(100000,999999)}.png`,
      file_type:  'screenshot',
      file_size:  rand(MB(0.2), MB(4)),
      file_date:  daysAgo(rand(0, 365)),
      source:     'screenshot',
      thumbnail_color: choice(THUMBNAIL_COLORS),
      tags:       Math.random() < 0.15 ? [choice(ALL_TAGS)] : [],
    });
  }

  // ─ Downloaded images ──────────────────────────────────────
  for (let i = 0; i < profile.downloads; i++) {
    rows.push({
      user_id:    userId,
      filename:   genFilename('download'),
      file_type:  'download',
      file_size:  rand(MB(0.5), MB(8)),
      file_date:  daysAgo(rand(0, 500)),
      source:     'download',
      thumbnail_color: choice(THUMBNAIL_COLORS),
      tags:       [],
    });
  }

  // ─ Recorded videos ────────────────────────────────────────
  for (let i = 0; i < profile.recordedVideos; i++) {
    const size = rand(MB(20), MB(800));
    rows.push({
      user_id:      userId,
      filename:     genFilename('recorded_video'),
      file_type:    'recorded_video',
      file_size:    size,
      file_date:    daysAgo(rand(0, 600)),
      source:       'recorded',
      is_short_clip: size < MB(30) && Math.random() < 0.3,
      thumbnail_color: choice(['#1E293B','#0F172A','#334155','#475569']),
      tags:         [],
    });
  }

  // ─ Saved / downloaded videos ──────────────────────────────
  for (let i = 0; i < profile.savedVideos; i++) {
    rows.push({
      user_id:   userId,
      filename:  genFilename('saved_video'),
      file_type: 'saved_video',
      file_size: rand(MB(15), GB(1.5)),
      file_date: daysAgo(rand(0, 400)),
      source:    'saved',
      thumbnail_color: choice(['#1E293B','#0F172A','#334155','#475569']),
      tags:      [],
    });
  }

  return rows;
}

// ── Mark duplicates ────────────────────────────────────────────────────────────
function markDuplicates(rows, count) {
  const photos = rows.filter(r => r.file_type === 'photo' || r.file_type === 'screenshot');
  let groupId = 1;
  let marked  = 0;
  let i       = 0;

  while (marked < count && i < photos.length - 2) {
    const groupSize = rand(2, 4);
    for (let g = 0; g < groupSize && i < photos.length; g++, i++) {
      photos[i].is_duplicate      = true;
      photos[i].duplicate_group_id = groupId;
      photos[i].is_best_in_group  = (g === 0);
    }
    groupId++;
    marked += groupSize;
  }
}

// ── Insert rows in batch ────────────────────────────────────────────────────────
async function insertMedia(client, rows) {
  const BATCH = 100;
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice  = rows.slice(i, i + BATCH);
    const values = [];
    const params = [];
    let   p      = 1;

    for (const r of slice) {
      values.push(
        `($${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++})`
      );
      params.push(
        r.user_id, r.filename, r.file_type, r.file_size, r.file_date,
        r.source,
        r.is_duplicate        || false,
        r.duplicate_group_id  || null,
        r.is_blurry           || false,
        r.is_short_clip       || false,
        r.is_best_in_group    || false,
        '{' + (r.tags || []).join(',') + '}',
        r.thumbnail_color     || '#CBD5E1'
      );
    }

    await client.query(
      `INSERT INTO media_files
         (user_id, filename, file_type, file_size, file_date,
          source, is_duplicate, duplicate_group_id,
          is_blurry, is_short_clip, is_best_in_group, tags, thumbnail_color)
       VALUES ${values.join(',')}`,
      params
    );
  }
}

// ── Main seed ─────────────────────────────────────────────────────────────────
async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Clear existing demo data
    await client.query(`DELETE FROM cleanup_history`);
    await client.query(`DELETE FROM album_media`);
    await client.query(`DELETE FROM albums`);
    await client.query(`DELETE FROM media_files`);
    await client.query(`DELETE FROM users`);

    // ── User 1: Alex Johnson (Heavy user — 98 GB / 128 GB) ────────────────────
    const hash1 = await bcrypt.hash('demo123', 10);
    const { rows: [alex] } = await client.query(
      `INSERT INTO users (name, email, password_hash, avatar_initials, avatar_color, total_storage)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      ['Alex Johnson', 'alex@demo.com', hash1, 'AJ', '#2563EB', GB(128)]
    );

    const alexMedia = generateMedia(alex.id, {
      cameraPhotos:  820,
      screenshots:   410,
      downloads:     380,
      recordedVideos: 92,
      savedVideos:   105,
    });
    markDuplicates(alexMedia, 124);

    await insertMedia(client, alexMedia);

    // Albums for Alex
    const { rows: [alexAlbum1] } = await client.query(
      `INSERT INTO albums (user_id, name, description, cover_color)
       VALUES ($1,$2,$3,$4) RETURNING id`,
      [alex.id, 'Vacation 2024', 'Trip to Costa Rica', '#16A34A']
    );
    await client.query(
      `INSERT INTO albums (user_id, name, description, is_secure, cover_color)
       VALUES ($1,$2,$3,$4,$5)`,
      [alex.id, 'Private', 'Secured personal files', true, '#DC2626']
    );
    await client.query(
      `INSERT INTO albums (user_id, name, description, cover_color)
       VALUES ($1,$2,$3,$4)`,
      [alex.id, 'Work Docs', 'Receipts and work screenshots', '#7C3AED']
    );

    // Cleanup history for Alex
    await client.query(
      `INSERT INTO cleanup_history (user_id, action_type, files_deleted, space_freed, cleaned_at)
       VALUES ($1,'bulk_delete',843,${GB(6.2)},$2),
              ($1,'bulk_delete',312,${GB(2.1)},$3)`,
      [alex.id, daysAgo(14), daysAgo(30)]
    );

    // ── User 2: Sam Rivera (Casual user — 45 GB / 64 GB) ──────────────────────
    const hash2 = await bcrypt.hash('demo456', 10);
    const { rows: [sam] } = await client.query(
      `INSERT INTO users (name, email, password_hash, avatar_initials, avatar_color, total_storage)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      ['Sam Rivera', 'sam@demo.com', hash2, 'SR', '#16A34A', GB(64)]
    );

    const samMedia = generateMedia(sam.id, {
      cameraPhotos:  390,
      screenshots:   185,
      downloads:     168,
      recordedVideos: 42,
      savedVideos:    48,
    });
    markDuplicates(samMedia, 45);

    await insertMedia(client, samMedia);

    // Albums for Sam
    await client.query(
      `INSERT INTO albums (user_id, name, description, cover_color)
       VALUES ($1,$2,$3,$4)`,
      [sam.id, 'Family', 'Family photos and videos', '#F59E0B']
    );
    await client.query(
      `INSERT INTO albums (user_id, name, description, is_secure, cover_color)
       VALUES ($1,$2,$3,$4,$5)`,
      [sam.id, 'Vault', 'Private files', true, '#DC2626']
    );

    await client.query('COMMIT');

    // Print summary
    const { rows: counts } = await client.query(
      `SELECT u.name, COUNT(m.id) AS media_count,
              SUM(m.file_size) AS used_bytes
       FROM users u
       LEFT JOIN media_files m ON m.user_id = u.id AND m.is_deleted = FALSE
       GROUP BY u.id, u.name`
    );

    console.log('\n✅ MediaSweep database seeded successfully!\n');
    console.log('─'.repeat(50));
    for (const row of counts) {
      const gb = (Number(row.used_bytes) / GB(1)).toFixed(1);
      console.log(`  ${row.name.padEnd(20)} ${String(row.media_count).padStart(5)} files  ~${gb} GB`);
    }
    console.log('─'.repeat(50));
    console.log('\n🔑 Demo Credentials:');
    console.log('   alex@demo.com  /  demo123  (Heavy user — 128 GB device)');
    console.log('   sam@demo.com   /  demo456  (Casual user — 64 GB device)\n');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Seed failed:', err.message);
    throw err;
  } finally {
    client.release();
    pool.end();
  }
}

seed();
