// ═══════════════════════════════════════════════════════════════════════════════
//  MediaSweep — Frontend Application
//  Single-page app with API integration + local demo fallback
// ═══════════════════════════════════════════════════════════════════════════════

const API = 'http://localhost:3000/api';

// ── App State ─────────────────────────────────────────────────────────────────
const state = {
  user:             null,
  token:            localStorage.getItem('ms_token') || null,
  screen:           'splash',
  groupType:        'duplicates',
  currentFiles:     [],
  selected:         new Set(),
  previewFile:      null,
  lastDeletedInfo:  null,
  undoTimer:        null,
  undoSecs:         30,
  searchFilters:    { source: null, date: null, tag: null },
  searchDebounce:   null,
  passcodeEntered:  '',
  demoMode:         false,   // true when backend is unavailable
};

// ── Demo data (used when backend is unavailable) ───────────────────────────────
const DEMO_USERS = {
  alex: {
    id: 1, name: 'Alex Johnson', email: 'alex@demo.com',
    avatarInitials: 'AJ', avatarColor: '#2563EB',
    totalStorage: 128 * 1024 * 1024 * 1024,
  },
  sam: {
    id: 2, name: 'Sam Rivera', email: 'sam@demo.com',
    avatarInitials: 'SR', avatarColor: '#16A34A',
    totalStorage: 64 * 1024 * 1024 * 1024,
  }
};

const DEMO_DASHBOARD = {
  alex: {
    storage: { total: 128*1024**3, used: 105.2*1024**3, free: 22.8*1024**3, percent: 82, freeable: 12.4*1024**3 },
    quickCleanup: [
      { key:'duplicates',   label:'Duplicates',    count:124,  bytes: 3.2*1024**3 },
      { key:'large-videos', label:'Large Videos',  count: 92,  bytes: 5.8*1024**3 },
      { key:'screenshots',  label:'Screenshots',   count:410,  bytes: 1.4*1024**3 },
      { key:'downloads',    label:'Downloads',     count:380,  bytes: 2.0*1024**3 },
      { key:'blurry',       label:'Blurry Photos', count: 89,  bytes: 0.5*1024**3 },
    ],
    lifetime: { totalFreed: 8.3*1024**3, totalDeleted: 1155 },
    totalFiles: 1807,
  },
  sam: {
    storage: { total: 64*1024**3, used: 44.8*1024**3, free: 19.2*1024**3, percent: 70, freeable: 5.1*1024**3 },
    quickCleanup: [
      { key:'duplicates',   label:'Duplicates',    count: 45,  bytes: 1.1*1024**3 },
      { key:'large-videos', label:'Large Videos',  count: 38,  bytes: 2.4*1024**3 },
      { key:'screenshots',  label:'Screenshots',   count:185,  bytes: 0.6*1024**3 },
      { key:'downloads',    label:'Downloads',     count:168,  bytes: 0.9*1024**3 },
      { key:'blurry',       label:'Blurry Photos', count: 32,  bytes: 0.15*1024**3 },
    ],
    lifetime: { totalFreed: 2.1*1024**3, totalDeleted: 312 },
    totalFiles: 833,
  }
};

const DEMO_ALBUMS = {
  alex: [
    { id:1, name:'Vacation 2024', description:'Costa Rica trip', is_secure:false, cover_color:'#16A34A', file_count:87 },
    { id:2, name:'Private Vault', description:'Secured files',   is_secure:true,  cover_color:'#DC2626', file_count:42 },
    { id:3, name:'Work Docs',     description:'Receipts & work', is_secure:false, cover_color:'#7C3AED', file_count:124 },
  ],
  sam: [
    { id:4, name:'Family',   description:'Family photos', is_secure:false, cover_color:'#F59E0B', file_count:56 },
    { id:5, name:'Vault',    description:'Private files', is_secure:true,  cover_color:'#DC2626', file_count:12 },
  ]
};

// Generate fake media thumbnails for demo
function makeDemoFiles(type, count, userKey) {
  const colors = ['#94A3B8','#CBD5E1','#FCA5A5','#86EFAC','#93C5FD','#FDE68A','#F9A8D4','#7DD3FC','#FCD34D','#4ADE80'];
  const sources = {
    'duplicates':   { source:'camera',     file_type:'photo',          isVideo: false },
    'large-videos': { source:'recorded',   file_type:'recorded_video', isVideo: true  },
    'screenshots':  { source:'screenshot', file_type:'screenshot',     isVideo: false },
    'downloads':    { source:'download',   file_type:'download',       isVideo: false },
    'blurry':       { source:'camera',     file_type:'photo',          isVideo: false },
  };
  const info = sources[type] || sources['screenshots'];
  const MB   = n => n * 1024 * 1024;

  return Array.from({ length: count }, (_, i) => ({
    id:           i + 1,
    filename:     info.isVideo ? `VID_${20240100+i}.mp4` : `IMG_${20240100+i}.jpg`,
    file_type:    info.file_type,
    file_size:    info.isVideo ? MB(50 + i * 30) : MB(1 + (i % 10)),
    file_date:    new Date(Date.now() - i * 86400000 * 5).toISOString(),
    source:       info.source,
    thumbnail_color: colors[i % colors.length],
    is_duplicate: type === 'duplicates',
    duplicate_group_id: type === 'duplicates' ? Math.floor(i / 3) : null,
    is_best_in_group:   type === 'duplicates' && (i % 3 === 0),
    is_blurry:    type === 'blurry',
    tags:         [],
  }));
}

// ── API helpers ────────────────────────────────────────────────────────────────
async function apiFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
  const res = await fetch(API + path, { ...options, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return res.json();
}

// Check if backend is reachable
async function checkBackend() {
  try {
    await fetch(API + '/health', { signal: AbortSignal.timeout(2000) });
    return true;
  } catch { return false; }
}

// ── Screen navigation ──────────────────────────────────────────────────────────
function navigate(screen, extra = {}) {
  document.querySelectorAll('.screen').forEach(el => {
    el.classList.remove('active');
  });
  const el = document.getElementById('screen-' + screen);
  if (!el) return;
  el.classList.add('active');
  state.screen = screen;

  // Update bottom nav active states
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === screen);
  });

  // Load screen data
  switch (screen) {
    case 'dashboard': loadDashboard(); break;
    case 'group':     loadGroup(extra.type || state.groupType); break;
    case 'albums':    loadAlbums(); break;
    case 'profile':   loadProfile(); break;
    case 'search':    break;
    case 'secure':    initSecure(); break;
  }
}

window.navigate = navigate;  // expose globally for HTML onclick

// ── SPLASH ────────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  // Try auto-login from saved token
  if (state.token) {
    try {
      const backendUp = await checkBackend();
      if (backendUp) {
        const user = await apiFetch('/auth/me');
        state.user  = user;
        state.demoMode = false;
        setTimeout(() => startScan(), 400);
        return;
      }
    } catch { /* fall through */ }
  }

  // Show splash after a beat
  setTimeout(() => {
    navigate('splash');
  }, 100);
});

// ── AUTH / LOGIN ───────────────────────────────────────────────────────────────
window.demoLogin = async function(userKey) {
  showLoading('Signing in…');
  try {
    const creds = { alex: ['alex@demo.com','demo123'], sam: ['sam@demo.com','demo456'] }[userKey];
    const backendUp = await checkBackend();

    if (backendUp) {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: creds[0], password: creds[1] }),
      });
      state.token = data.token;
      state.user  = data.user;
      state.demoMode = false;
      localStorage.setItem('ms_token', data.token);
    } else {
      // Demo mode — no backend needed
      state.user     = DEMO_USERS[userKey];
      state.demoMode = true;
      state.demoKey  = userKey;
    }
    hideLoading();
    startScan();
  } catch (err) {
    hideLoading();
    showError('login-error', err.message);
  }
};

window.handleLogin = async function(e) {
  e.preventDefault();
  const email    = document.getElementById('email-input').value.trim();
  const password = document.getElementById('password-input').value;
  showLoading('Signing in…');

  try {
    const backendUp = await checkBackend();

    if (backendUp) {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      state.token = data.token;
      state.user  = data.user;
      state.demoMode = false;
      localStorage.setItem('ms_token', data.token);
    } else {
      // Demo fallback
      const key = email.includes('alex') ? 'alex' : email.includes('sam') ? 'sam' : null;
      if (!key || (key === 'alex' && password !== 'demo123') || (key === 'sam' && password !== 'demo456')) {
        throw new Error('Invalid credentials. Try alex@demo.com / demo123 or sam@demo.com / demo456');
      }
      state.user     = DEMO_USERS[key];
      state.demoMode = true;
      state.demoKey  = key;
    }
    hideLoading();
    startScan();
  } catch (err) {
    hideLoading();
    showError('login-error', err.message);
  }
};

window.togglePassword = function() {
  const input = document.getElementById('password-input');
  input.type = input.type === 'password' ? 'text' : 'password';
};

window.logout = function() {
  localStorage.removeItem('ms_token');
  state.token = null;
  state.user  = null;
  state.demoMode = false;
  navigate('login');
  toast('Signed out');
};

// ── SCANNING ANIMATION ────────────────────────────────────────────────────────
function startScan() {
  navigate('scanning');
  const steps = [
    'Counting photos…',
    'Detecting duplicates…',
    'Analysing videos…',
    'Checking for blurry images…',
    'Grouping by age & source…',
    'Calculating storage…',
  ];
  const stepsEl = document.getElementById('scan-steps');
  stepsEl.innerHTML = '';
  steps.forEach(s => {
    const li = document.createElement('li');
    li.textContent = s;
    stepsEl.appendChild(li);
  });

  const fill   = document.getElementById('scan-fill');
  const pct    = document.getElementById('scan-pct');
  const status = document.getElementById('scan-status');
  let   i      = 0;
  let   p      = 0;

  const interval = setInterval(() => {
    p += Math.random() * 22 + 8;
    if (p >= 100) { p = 100; clearInterval(interval); }
    fill.style.width = p + '%';
    pct.textContent  = Math.round(p) + '%';

    const stepIdx = Math.floor((p / 100) * steps.length);
    if (stepIdx > i && i < steps.length) {
      stepsEl.children[i].classList.add('done');
      i = stepIdx;
      if (i < steps.length) status.textContent = steps[i];
    }

    if (p >= 100) {
      setTimeout(() => navigate('dashboard'), 600);
    }
  }, 400);
}

// ── DASHBOARD ─────────────────────────────────────────────────────────────────
async function loadDashboard() {
  if (!state.user) return;

  // Set greeting
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  document.getElementById('dash-greeting').textContent = greet + ',';
  document.getElementById('dash-name').textContent = state.user.name.split(' ')[0];

  // Set avatar
  const av = document.getElementById('dash-avatar');
  av.textContent        = state.user.avatarInitials;
  av.style.background   = state.user.avatarColor;

  try {
    const data = state.demoMode
      ? DEMO_DASHBOARD[state.demoKey]
      : await apiFetch('/media/dashboard');

    renderStorageCard(data.storage);
    renderCleanupList(data.quickCleanup);
    await renderAgeList();

    // Lifetime savings
    const freed = data.lifetime.totalFreed;
    if (freed > 0) {
      document.getElementById('savings-banner').style.display = 'flex';
      document.getElementById('savings-title').textContent = `You've freed ${formatBytes(freed)} total`;
    }
  } catch (err) {
    toast('Failed to load dashboard: ' + err.message);
  }
}

function renderStorageCard(s) {
  document.getElementById('storage-nums').textContent =
    `${formatBytes(s.used)} / ${formatBytes(s.total)}`;
  document.getElementById('storage-bar').style.width = s.percent + '%';
  document.getElementById('free-badge').textContent  = `${formatBytes(s.free)} free`;
  document.getElementById('freeable').textContent    = `Can free ${formatBytes(s.freeable)}`;

  // Color bar based on usage
  const bar = document.getElementById('storage-bar');
  bar.style.background = s.percent > 85 ? '#FCA5A5' : s.percent > 60 ? '#FDE68A' : 'white';
}

function renderCleanupList(items) {
  const icons = {
    duplicates:    { emoji:'📋', bg:'#EFF6FF' },
    'large-videos':{ emoji:'🎥', bg:'#FFF7ED' },
    screenshots:   { emoji:'📸', bg:'#F0FDF4' },
    downloads:     { emoji:'⬇️', bg:'#FDF4FF' },
    blurry:        { emoji:'🔍', bg:'#FFFBEB' },
  };
  const container = document.getElementById('cleanup-list');
  container.innerHTML = '';
  items.forEach(item => {
    const { emoji, bg } = icons[item.key] || { emoji:'📁', bg:'#F8FAFC' };
    const row = document.createElement('div');
    row.className = 'cleanup-row';
    row.innerHTML = `
      <div class="cleanup-icon" style="background:${bg}">${emoji}</div>
      <div class="cleanup-info">
        <div class="cleanup-name">${item.label}</div>
        <div class="cleanup-size">${item.count} files · ${formatBytes(item.bytes)}</div>
      </div>
      <button class="review-btn" onclick="navigate('group', {type:'${item.key}'})">Review</button>
    `;
    container.appendChild(row);
  });
}

async function renderAgeList() {
  const container = document.getElementById('age-list');
  container.innerHTML = '';
  try {
    const data = state.demoMode
      ? getDemoAgeData()
      : await apiFetch('/media/by-age');

    data.forEach(group => {
      if (group.count === 0) return;
      const row = document.createElement('div');
      row.className = 'age-row';
      row.innerHTML = `
        <span class="age-label">${group.label}</span>
        <div class="age-meta">
          <span class="age-count">${group.count} files</span>
          <span class="age-size">${formatBytes(group.bytes)}</span>
          <span>→</span>
        </div>
      `;
      row.onclick = () => navigate('group', { type: 'screenshots', ageFilter: group.key });
      container.appendChild(row);
    });
  } catch { /* ignore */ }
}

function getDemoAgeData() {
  const key = state.demoKey;
  const base = key === 'alex' ? 1807 : 833;
  return [
    { key:'under1month',  label:'Under 1 Month',  count: Math.round(base*0.12), bytes: Math.round(base*0.12)*2*1024**2 },
    { key:'1to3months',   label:'1–3 Months',     count: Math.round(base*0.18), bytes: Math.round(base*0.18)*3*1024**2 },
    { key:'3to6months',   label:'3–6 Months',     count: Math.round(base*0.25), bytes: Math.round(base*0.25)*3.5*1024**2 },
    { key:'6to12months',  label:'6–12 Months',    count: Math.round(base*0.28), bytes: Math.round(base*0.28)*4*1024**2 },
    { key:'over1year',    label:'1 Year+',         count: Math.round(base*0.17), bytes: Math.round(base*0.17)*5*1024**2 },
  ];
}

// ── MEDIA GROUP ───────────────────────────────────────────────────────────────
let currentGroupContext = {};

async function loadGroup(type) {
  state.groupType     = type;
  currentGroupContext = { type };
  state.selected.clear();
  updateDeleteBar();

  const titles = {
    duplicates:    'Duplicates',
    'large-videos':'Large Videos',
    screenshots:   'Screenshots',
    downloads:     'Downloads',
    blurry:        'Blurry Photos',
  };
  document.getElementById('group-title').textContent = titles[type] || type;
  document.getElementById('media-grid').innerHTML = '<div class="skeleton-row" style="grid-column:1/-1;height:200px"></div>';

  try {
    let data;
    if (state.demoMode) {
      const counts = {
        duplicates:   DEMO_DASHBOARD[state.demoKey].quickCleanup[0].count,
        'large-videos': DEMO_DASHBOARD[state.demoKey].quickCleanup[1].count,
        screenshots:  DEMO_DASHBOARD[state.demoKey].quickCleanup[2].count,
        downloads:    DEMO_DASHBOARD[state.demoKey].quickCleanup[3].count,
        blurry:       DEMO_DASHBOARD[state.demoKey].quickCleanup[4].count,
      };
      const files = makeDemoFiles(type, Math.min(counts[type] || 60, 60), state.demoKey);
      data = { files, totalCount: counts[type] || 60, totalBytes: files.reduce((s,f) => s + f.file_size, 0) };
      if (type === 'duplicates') {
        data.groups     = groupDuplicateFiles(files);
        data.savingsBytes = data.totalBytes * 0.6;
      }
    } else {
      const ep = { duplicates:'/media/duplicates', 'large-videos':'/media/large-videos',
                   screenshots:'/media/screenshots', downloads:'/media/downloads', blurry:'/media/blurry' }[type];
      data = await apiFetch(ep);
    }

    state.currentFiles = data.files || (data.groups ? data.groups.flat() : []);
    document.getElementById('group-count').textContent = `${data.totalCount} files`;
    document.getElementById('group-size').textContent  = formatBytes(data.totalBytes);

    renderMediaGrid(state.currentFiles, type);
  } catch (err) {
    document.getElementById('media-grid').innerHTML = `<p style="padding:20px;color:var(--text-2)">Error: ${err.message}</p>`;
  }
}

function groupDuplicateFiles(files) {
  const groups = {};
  files.forEach(f => {
    const g = f.duplicate_group_id || 0;
    if (!groups[g]) groups[g] = [];
    groups[g].push(f);
  });
  return Object.values(groups);
}

function renderMediaGrid(files, type) {
  const grid = document.getElementById('media-grid');
  grid.innerHTML = '';
  files.forEach(file => {
    const div = document.createElement('div');
    div.className = 'media-thumb';
    div.dataset.id = file.id;

    const isVideo = file.file_type.includes('video');
    let badge = '';
    if (file.is_best_in_group) badge = '<span class="thumb-badge badge-best">BEST</span>';
    else if (file.is_duplicate) badge = '<span class="thumb-badge badge-dup">DUP</span>';
    else if (file.is_blurry) badge = '<span class="thumb-badge badge-blur">BLUR</span>';
    else if (isVideo) badge = '<span class="thumb-badge badge-vid">▶</span>';

    div.innerHTML = `
      <div class="media-thumb-bg" style="background:${file.thumbnail_color}">
        ${isVideo ? '🎬' : '🖼'}
      </div>
      ${badge}
      <span class="thumb-size">${formatBytes(file.file_size)}</span>
    `;
    div.addEventListener('click', (e) => {
      if (state.selected.size > 0) {
        toggleSelect(file.id, div);
      } else {
        openPreview(file);
      }
    });
    div.addEventListener('longpress', () => toggleSelect(file.id, div));

    // Long press detection
    let pressTimer;
    div.addEventListener('pointerdown', () => {
      pressTimer = setTimeout(() => toggleSelect(file.id, div), 400);
    });
    div.addEventListener('pointerup', () => clearTimeout(pressTimer));
    div.addEventListener('pointermove', () => clearTimeout(pressTimer));

    grid.appendChild(div);
  });
}

function toggleSelect(fileId, el) {
  if (state.selected.has(fileId)) {
    state.selected.delete(fileId);
    el.classList.remove('selected');
  } else {
    state.selected.add(fileId);
    el.classList.add('selected');
  }
  updateDeleteBar();
}

window.toggleSelectAll = function() {
  if (state.selected.size === state.currentFiles.length) {
    // Deselect all
    state.selected.clear();
    document.querySelectorAll('.media-thumb').forEach(el => el.classList.remove('selected'));
  } else {
    // Select all
    state.currentFiles.forEach(f => state.selected.add(f.id));
    document.querySelectorAll('.media-thumb').forEach(el => el.classList.add('selected'));
  }
  updateDeleteBar();
};

function updateDeleteBar() {
  const bar = document.getElementById('delete-bar');
  const count = state.selected.size;
  if (count > 0) {
    bar.classList.remove('hidden');
    document.getElementById('delete-count-label').textContent = `${count} selected`;
  } else {
    bar.classList.add('hidden');
  }
}

window.bulkDelete = async function() {
  const ids = Array.from(state.selected);
  if (ids.length === 0) return;

  const selectedFiles = state.currentFiles.filter(f => ids.includes(f.id));
  const totalBytes    = selectedFiles.reduce((s, f) => s + Number(f.file_size), 0);

  try {
    if (!state.demoMode) {
      const data = await apiFetch('/media/bulk', {
        method: 'DELETE',
        body: JSON.stringify({ ids }),
      });
    }
    // In demo mode: simulate delete
    state.lastDeletedInfo = { count: ids.length, bytes: totalBytes, ids };

    // Show success screen
    document.getElementById('success-freed').textContent = formatBytes(totalBytes);
    document.getElementById('success-count').textContent = `${ids.length} files removed`;
    navigate('success');
    startUndoCountdown();
  } catch (err) {
    toast('Delete failed: ' + err.message);
  }
};

// ── PREVIEW ────────────────────────────────────────────────────────────────────
function openPreview(file) {
  state.previewFile = file;
  const isVideo = file.file_type.includes('video');

  document.getElementById('preview-thumb').style.background = file.thumbnail_color;
  document.getElementById('preview-play-icon').textContent  = isVideo ? '▶' : '';
  document.getElementById('prev-name').textContent   = file.filename;
  document.getElementById('prev-size').textContent   = formatBytes(file.file_size);
  document.getElementById('prev-source').textContent = capitalize(file.source);
  document.getElementById('prev-date').textContent   = formatDate(file.file_date);

  // Tags
  const tagsEl = document.getElementById('prev-tags');
  tagsEl.innerHTML = '';
  (file.tags || []).forEach(t => {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.textContent = t;
    tagsEl.appendChild(pill);
  });

  navigate('preview');
}

window.deletePreviewFile = async function() {
  const file = state.previewFile;
  if (!file) return;
  try {
    if (!state.demoMode) await apiFetch('/media/' + file.id, { method: 'DELETE' });
    state.lastDeletedInfo = { count: 1, bytes: file.file_size, ids: [file.id] };
    document.getElementById('success-freed').textContent = formatBytes(file.file_size);
    document.getElementById('success-count').textContent = `1 file removed`;
    navigate('success');
    startUndoCountdown();
  } catch (err) {
    toast('Delete failed: ' + err.message);
  }
};

window.addTagPrompt = function() {
  const tags = ['Work','Personal','Travel','Family','Receipts','Memories','Favorites'];
  const tag  = tags[Math.floor(Math.random() * tags.length)];
  if (!state.previewFile.tags) state.previewFile.tags = [];
  if (!state.previewFile.tags.includes(tag)) {
    state.previewFile.tags.push(tag);
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.textContent = tag;
    document.getElementById('prev-tags').appendChild(pill);
    toast(`Tag "${tag}" added`);
  }
};

// ── SEARCH ────────────────────────────────────────────────────────────────────
window.toggleChip = function(el, filterType) {
  const group = el.parentElement;
  group.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  state.searchFilters[filterType] = el.dataset.val;
};

window.debounceSearch = function() {
  clearTimeout(state.searchDebounce);
  state.searchDebounce = setTimeout(runSearch, 500);
};

window.runSearch = async function() {
  const q      = document.getElementById('search-input').value.trim();
  const source = state.searchFilters.source;
  const date   = state.searchFilters.date;
  const tag    = state.searchFilters.tag;

  const container = document.getElementById('search-results');
  container.innerHTML = '<div class="skeleton-row" style="height:120px"></div>';

  try {
    let files;
    if (state.demoMode) {
      // Generate demo search results
      files = makeDemoFiles('screenshots', 24, state.demoKey).filter(f =>
        (!q      || f.filename.toLowerCase().includes(q.toLowerCase())) &&
        (!source || f.source === source)
      );
    } else {
      const params = new URLSearchParams();
      if (q)      params.set('q', q);
      if (source) params.set('source', source);
      if (date)   params.set('dateRange', date);
      if (tag)    params.set('tags', tag);
      const data = await apiFetch('/media/search?' + params);
      files = data.files;
    }

    if (files.length === 0) {
      container.innerHTML = '<p class="empty-hint">No results found.</p>';
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'results-grid';
    files.slice(0, 60).forEach(file => {
      const div = document.createElement('div');
      div.className = 'media-thumb';
      const isVideo = file.file_type.includes('video');
      div.innerHTML = `
        <div class="media-thumb-bg" style="background:${file.thumbnail_color}">${isVideo ? '🎬' : '🖼'}</div>
        <span class="thumb-size">${formatBytes(file.file_size)}</span>
      `;
      div.onclick = () => openPreview(file);
      grid.appendChild(div);
    });
    container.innerHTML = `<p style="font-size:.82rem;color:var(--text-2);margin-bottom:8px">${files.length} results</p>`;
    container.appendChild(grid);
  } catch (err) {
    container.innerHTML = `<p class="empty-hint">Error: ${err.message}</p>`;
  }
};

// ── ALBUMS ────────────────────────────────────────────────────────────────────
async function loadAlbums() {
  const grid = document.getElementById('album-grid');
  grid.innerHTML = '<div class="skeleton-row"></div>';
  try {
    let albums;
    if (state.demoMode) {
      albums = DEMO_ALBUMS[state.demoKey];
    } else {
      const data = await apiFetch('/cleanup/albums');
      albums = data.albums;
    }
    grid.innerHTML = '';
    albums.forEach(album => {
      const card = document.createElement('div');
      card.className = 'album-card';
      card.innerHTML = `
        <div class="album-cover" style="background:${album.cover_color}20">
          ${album.is_secure ? '🔒' : '🗂'}
        </div>
        <div class="album-footer">
          <div class="album-name">${album.name}</div>
          <div class="album-count">${album.file_count || 0} files</div>
          ${album.is_secure ? '<div class="album-secure">🔐 Protected</div>' : ''}
        </div>
      `;
      card.onclick = () => album.is_secure ? navigate('secure') : toast(`Opened "${album.name}"`);
      grid.appendChild(card);
    });
  } catch (err) {
    grid.innerHTML = `<p style="padding:20px;color:var(--text-2)">Error: ${err.message}</p>`;
  }
}

window.createAlbumPrompt = function() {
  const name = prompt('Album name:');
  if (!name) return;
  toast(`Album "${name}" created!`);
};

// ── SECURE FOLDER ─────────────────────────────────────────────────────────────
let secureEntry = '';

function initSecure() {
  secureEntry = '';
  document.getElementById('secure-error').classList.add('hidden');
  document.getElementById('secure-stats').classList.add('hidden');
  updatePasscodeDots();
  buildNumpad();
}

function buildNumpad() {
  const numpad = document.getElementById('numpad');
  numpad.innerHTML = '';
  [1,2,3,4,5,6,7,8,9,'⌫',0,'✓'].forEach(n => {
    const btn = document.createElement('button');
    btn.className = 'numpad-btn';
    btn.textContent = n;
    btn.onclick = () => handlePasscode(String(n));
    numpad.appendChild(btn);
  });
}

function handlePasscode(key) {
  if (key === '⌫') {
    secureEntry = secureEntry.slice(0, -1);
  } else if (key === '✓') {
    checkPasscode();
    return;
  } else if (secureEntry.length < 4) {
    secureEntry += key;
    if (secureEntry.length === 4) checkPasscode();
  }
  updatePasscodeDots();
}

function updatePasscodeDots() {
  const dots = document.querySelectorAll('.dot');
  dots.forEach((d, i) => d.classList.toggle('filled', i < secureEntry.length));
}

function checkPasscode() {
  if (secureEntry === '1234') {
    document.getElementById('secure-error').classList.add('hidden');
    document.getElementById('secure-stats').classList.remove('hidden');
    document.getElementById('hidden-photos').textContent = state.demoKey === 'alex' ? '42' : '12';
    document.getElementById('hidden-videos').textContent = state.demoKey === 'alex' ? '8'  : '3';
    toast('Secure folder unlocked!');
  } else {
    document.getElementById('secure-error').classList.remove('hidden');
    secureEntry = '';
    updatePasscodeDots();
  }
}

// ── PROFILE ───────────────────────────────────────────────────────────────────
async function loadProfile() {
  if (!state.user) return;
  const av = document.getElementById('profile-avatar');
  av.textContent      = state.user.avatarInitials;
  av.style.background = state.user.avatarColor;
  document.getElementById('profile-name').textContent  = state.user.name;
  document.getElementById('profile-email').textContent = state.user.email;

  try {
    let stats;
    if (state.demoMode) {
      const d = DEMO_DASHBOARD[state.demoKey];
      stats = { totalFreed: d.lifetime.totalFreed, totalFiles: d.lifetime.totalDeleted, totalSessions: 2 };
    } else {
      stats = await apiFetch('/cleanup/stats');
    }
    document.getElementById('stat-freed').textContent    = formatBytes(stats.totalFreed || stats.totalBytes);
    document.getElementById('stat-files').textContent    = stats.totalFiles || stats.totalDeleted || 0;
    document.getElementById('stat-sessions').textContent = stats.totalSessions || 0;
  } catch { /* ignore */ }

  // Restore dark mode preference
  const isDark = localStorage.getItem('ms_dark') === '1';
  document.getElementById('dark-mode-cb').checked = isDark;
}

window.toggleDark = function(cb) {
  document.body.classList.toggle('dark', cb.checked);
  localStorage.setItem('ms_dark', cb.checked ? '1' : '0');
};

// Apply saved dark mode preference on load
if (localStorage.getItem('ms_dark') === '1') document.body.classList.add('dark');

// ── UNDO / SUCCESS ────────────────────────────────────────────────────────────
function startUndoCountdown() {
  clearInterval(state.undoTimer);
  state.undoSecs = 30;
  document.getElementById('undo-secs').textContent = state.undoSecs;
  document.getElementById('undo-countdown').classList.remove('hidden');
  document.getElementById('undo-btn').disabled = false;

  state.undoTimer = setInterval(() => {
    state.undoSecs--;
    document.getElementById('undo-secs').textContent = state.undoSecs;
    if (state.undoSecs <= 0) {
      clearInterval(state.undoTimer);
      document.getElementById('undo-btn').disabled = true;
      document.getElementById('undo-countdown').textContent = 'Undo window expired';
    }
  }, 1000);
}

window.undoDelete = async function() {
  if (!state.lastDeletedInfo) return;
  try {
    if (!state.demoMode) {
      await apiFetch('/media/undo', { method: 'POST' });
    }
    clearInterval(state.undoTimer);
    toast(`✓ ${state.lastDeletedInfo.count} files restored`);
    navigate('dashboard');
  } catch (err) {
    toast('Undo failed: ' + err.message);
  }
};

// ── UTILITIES ─────────────────────────────────────────────────────────────────
function formatBytes(bytes) {
  const b = Number(bytes);
  if (!b || isNaN(b)) return '0 B';
  if (b >= 1024 ** 3) return (b / 1024 ** 3).toFixed(1) + ' GB';
  if (b >= 1024 ** 2) return (b / 1024 ** 2).toFixed(1) + ' MB';
  if (b >= 1024)      return (b / 1024).toFixed(0) + ' KB';
  return b + ' B';
}

function formatDate(dateStr) {
  if (!dateStr) return '–';
  return new Date(dateStr).toLocaleDateString('en-US', { year:'numeric', month:'long', day:'numeric' });
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '–';
}

function toast(msg, duration = 3000) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), duration);
}

function showLoading(msg = 'Loading…') {
  document.getElementById('loading-overlay').classList.remove('hidden');
  document.getElementById('loading-text').textContent = msg;
}

function hideLoading() {
  document.getElementById('loading-overlay').classList.add('hidden');
}

function showError(elemId, msg) {
  const el = document.getElementById(elemId);
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 5000);
}

// Expose currentGroupContext for back navigation from preview
window.currentGroupContext = currentGroupContext;
