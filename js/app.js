// -----------------------------
// Library (defaults + user additions)
// -----------------------------

const BUILTIN_LIBRARIES_URL = './libraries.json';
let BUILTIN_LIBRARIES = [];
let DEFAULT_LIBRARY = [];
let ACTIVE_BUILTIN_ID = null;

const LS_KEY = 'birdcam_library_v2';
const LS_CUSTOM_KEY = 'birdcam_custom_libraries_v1';
const LS_ACTIVE_KEY = 'birdcam_active_library_v1';

function parseYouTubeId(url){
  try{
    const u = new URL(url);
    // youtu.be/<id>
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id || null;
    }
    // /watch?v=<id>
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    // /live/<id>
    const parts = u.pathname.split('/').filter(Boolean);
    const liveIdx = parts.indexOf('live');
    if (liveIdx !== -1 && parts[liveIdx+1]) return parts[liveIdx+1];
    // /embed/<id>
    const embedIdx = parts.indexOf('embed');
    if (embedIdx !== -1 && parts[embedIdx+1]) return parts[embedIdx+1];
    return null;
  } catch {
    return null;
  }
}

function normalizeLibrary(entries){
  const out = [];
  const seen = new Set();
  for (const e of entries || []) {
    const name = String(e?.name || '').trim() || 'Untitled Stream';
    const url = String(e?.url || '').trim();
    const id = parseYouTubeId(url);
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ name, url, id });
  }
  return out;
}

function loadLibraryFromStorage(){
  const raw = localStorage.getItem(LS_KEY);
  if (!raw) return null;
  try{
    const parsed = JSON.parse(raw);
    // Allow either array of {name,url} or {items:[...]}
    const items = Array.isArray(parsed) ? parsed : parsed?.items;
    const lib = normalizeLibrary(items);
    return lib.length ? lib : null;
  } catch {
    return null;
  }
}

function saveLibrary(lib){
  localStorage.setItem(LS_KEY, JSON.stringify({ items: lib.map(({name,url}) => ({name,url})) }));
}

async function loadBuiltinLibraries(){
  try{
    const res = await fetch(BUILTIN_LIBRARIES_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error('libraries not found');
    const parsed = await res.json();
    const libs = Array.isArray(parsed) ? parsed : parsed?.libraries;
    const normalized = (libs || []).map((lib, idx)=>{
      const id = String(lib?.id || `lib-${idx}`).trim() || `lib-${idx}`;
      const name = String(lib?.name || id).trim() || id;
      const items = normalizeLibrary(lib?.items || []);
      return { id, name, items };
    }).filter(l => l.items.length);
    return normalized;
  } catch {
    return [];
  }
}

let LIB = [];
let libReadyResolve;
const libReady = new Promise((resolve)=>{ libReadyResolve = resolve; });

let CUSTOM_LIBRARIES = [];
let ACTIVE_SOURCE = { type: 'builtin', id: null };

async function initLibrary(){
  BUILTIN_LIBRARIES = await loadBuiltinLibraries();
  DEFAULT_LIBRARY = BUILTIN_LIBRARIES[0]?.items || [];
  ACTIVE_BUILTIN_ID = BUILTIN_LIBRARIES[0]?.id || null;
  CUSTOM_LIBRARIES = loadCustomLibraries();
  ACTIVE_SOURCE = loadActiveSource() || { type: 'builtin', id: ACTIVE_BUILTIN_ID };
  const stored = loadLibraryFromStorage();
  LIB = (stored && stored.length) ? stored : DEFAULT_LIBRARY;
  if (!stored && LIB.length) saveLibrary(LIB);
  libReadyResolve();
}

// -----------------------------
// UI: grid + players
// -----------------------------

const grid = document.getElementById('grid');
const streamCountSel = document.getElementById('streamCount');
const filterSel = document.getElementById('filterMode');
const intensity = document.getElementById('intensity');
const hoverUnmute = document.getElementById('hoverUnmute');
const playAllBtn = document.getElementById('playAll');
const fitToggleBtn = document.getElementById('fitToggle');

const openLibraryBtn = document.getElementById('openLibrary');
const closeLibraryBtn = document.getElementById('closeLibrary');
const modalBackdrop = document.getElementById('modalBackdrop');
const fullBackdrop = document.getElementById('fullBackdrop');
const fullStage = document.getElementById('fullStage');
const libraryList = document.getElementById('libraryList');
const builtinLibrarySel = document.getElementById('builtinLibrary');
const loadLibraryBtn = document.getElementById('loadLibrary');
const customLibrarySel = document.getElementById('customLibrary');
const loadCustomLibraryBtn = document.getElementById('loadCustomLibrary');
const deleteCustomLibraryBtn = document.getElementById('deleteCustomLibrary');

const newName = document.getElementById('newName');
const newUrl = document.getElementById('newUrl');
const addStreamBtn = document.getElementById('addStream');
const exportBtn = document.getElementById('exportLibrary');
const importBtn = document.getElementById('importLibrary');
const libraryJson = document.getElementById('libraryJson');
const libraryName = document.getElementById('libraryName');

const isHttp = location.protocol === 'http:' || location.protocol === 'https:';
const origin = (location.origin && location.origin !== 'null') ? location.origin : '';

// State per tile
let tiles = []; // { tileEl, nameEl, playerHostId, player, libIndex, isMuted, camLabel }

// YouTube API ready gate
let ytReady = false;

// Layout
function applyGridLayout(count){
  const isMobile = window.matchMedia('(max-width: 920px)').matches;
  if (isMobile) {
    grid.style.gridTemplateColumns = '1fr';
    grid.style.gridTemplateRows = '';
    grid.style.gridAutoRows = 'auto';
    // Allow the page to scroll naturally on small screens.
    document.body.style.overflow = 'auto';
    grid.style.height = 'auto';
    return;
  }

  let cols;
  if (count === 2 || count === 4) cols = 2;
  else cols = 4;
  const rows = Math.ceil(count / cols);
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  grid.style.gridAutoRows = '';
  // Keep the grid filling the viewport in both directions.
  document.body.style.overflow = 'hidden';
  grid.style.height = '100%';
}

function ytWatchLink(id){
  return `https://www.youtube.com/watch?v=${id}`;
}

let fullTile = null;
let fullPlaceholder = null;
function openFullscreen(t){
  if (!t?.tileEl || fullTile) return;
  fullTile = t;

  const first = t.tileEl.getBoundingClientRect();
  fullPlaceholder = document.createElement('div');
  fullPlaceholder.className = 'tile-placeholder';
  fullPlaceholder.style.height = `${first.height}px`;
  fullPlaceholder.style.width = `${first.width}px`;
  t.tileEl.parentNode.insertBefore(fullPlaceholder, t.tileEl);

  fullBackdrop.classList.add('open');
  fullBackdrop.setAttribute('aria-hidden', 'false');

  fullStage.appendChild(t.tileEl);
  t.tileEl.classList.add('fullscreen');

  const last = t.tileEl.getBoundingClientRect();
  const dx = first.left - last.left;
  const dy = first.top - last.top;
  const sx = first.width / last.width;
  const sy = first.height / last.height;

  t.tileEl.style.transformOrigin = 'top left';
  t.tileEl.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
  t.tileEl.style.transition = 'transform 220ms ease';
  requestAnimationFrame(()=>{
    t.tileEl.style.transform = 'translate(0, 0) scale(1, 1)';
  });

  // Kick playback with a user gesture
  try { t.player?.playVideo?.(); } catch {}
}

function closeFullscreen(){
  if (!fullTile) return;
  const tileEl = fullTile.tileEl;
  const first = tileEl.getBoundingClientRect();

  fullPlaceholder.parentNode.insertBefore(tileEl, fullPlaceholder);
  tileEl.classList.remove('fullscreen');

  const last = tileEl.getBoundingClientRect();
  const dx = first.left - last.left;
  const dy = first.top - last.top;
  const sx = first.width / last.width;
  const sy = first.height / last.height;

  tileEl.style.transformOrigin = 'top left';
  tileEl.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
  tileEl.style.transition = 'transform 220ms ease';
  requestAnimationFrame(()=>{
    tileEl.style.transform = 'translate(0, 0) scale(1, 1)';
  });

  const cleanup = ()=>{
    tileEl.style.transition = '';
    tileEl.style.transform = '';
    fullPlaceholder?.remove();
    fullPlaceholder = null;
    fullTile = null;
  };
  tileEl.addEventListener('transitionend', cleanup, { once: true });

  fullBackdrop.classList.remove('open');
  fullBackdrop.setAttribute('aria-hidden', 'true');
}

function addStreamToCustomLibrary(libId, item){
  const target = CUSTOM_LIBRARIES.find(l => l.id === libId);
  if (!target) return;
  if (!item?.id) return;
  if (target.items.some(s => s.id === item.id)) return;
  target.items.push({ name: item.name, url: item.url, id: item.id });
  saveCustomLibraries();
  if (ACTIVE_SOURCE?.type === 'custom' && ACTIVE_SOURCE.id === libId) {
    LIB = target.items.slice();
    saveLibrary(LIB);
    renderLibrary();
    updateAllSelects();
    if (ytReady) initPlayers();
  }
}

function makeTile(i){
  const cam = `CAM-${String(i+1).padStart(2,'0')}`;

  const tile = document.createElement('section');
  tile.className = 'tile';

  const crt = document.createElement('div');
  crt.className = 'crt';

  const wrap = document.createElement('div');
  wrap.className = 'videoWrap';

  const playerHost = document.createElement('div');
  const hostId = `player-${i}-${Math.random().toString(16).slice(2)}`;
  playerHost.id = hostId;
  playerHost.className = 'player';

  wrap.appendChild(playerHost);

  const roll = document.createElement('div');
  roll.className = 'roll';

  const hud = document.createElement('div');
  hud.className = 'hud';

  const top = document.createElement('div');
  top.className = 'hudTop';

  const badge = document.createElement('div');
  badge.className = 'badge';
  badge.innerHTML = `<span class="cam">${cam}</span><span class="name" id="name-${i}">--</span>`;

  const stamp = document.createElement('div');
  stamp.className = 'stamp';
  stamp.innerHTML = `<div>CH ${String(i+1).padStart(2,'0')} • LIVE</div><div id="t${i}">--:--:--</div>`;

  top.appendChild(badge);
  top.appendChild(stamp);

  const bottom = document.createElement('div');
  bottom.className = 'hudBottom';

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.innerHTML = `
    <div class="small">GAIN: ${Math.floor(70+Math.random()*20)}%</div>
    <div class="small">SYNC: OK</div>
  `;

  const actions = document.createElement('div');
  actions.className = 'actions';

  const swapBtn = document.createElement('button');
  swapBtn.type = 'button';
  swapBtn.className = 'tileBtn';
  swapBtn.textContent = 'SWAP';

  const starSelect = document.createElement('select');
  starSelect.className = 'tileSelect';
  starSelect.setAttribute('aria-label', 'Add to custom library');

  const fullBtn = document.createElement('button');
  fullBtn.type = 'button';
  fullBtn.className = 'tileBtn iconBtn';
  fullBtn.setAttribute('aria-label', 'Fullscreen');
  fullBtn.innerHTML = '<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 9V4h5v2H6v3H4zm14 0V6h-3V4h5v5h-2zm-9 11H4v-5h2v3h3v2zm11-5v5h-5v-2h3v-3h2z\"/></svg>';

  const pickSelect = document.createElement('select');
  pickSelect.className = 'tileSelect';
  pickSelect.setAttribute('aria-label', 'Pick stream');

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'tileBtn';
  muteBtn.textContent = 'MUTE';

  const ytA = document.createElement('a');
  ytA.className = 'tileBtn';
  ytA.target = '_blank';
  ytA.rel = 'noreferrer noopener';
  ytA.textContent = 'YT';

  actions.appendChild(swapBtn);
  actions.appendChild(starSelect);
  actions.appendChild(fullBtn);
  actions.appendChild(pickSelect);
  actions.appendChild(muteBtn);
  actions.appendChild(ytA);

  const signal = document.createElement('div');
  signal.className = 'signal';
  signal.setAttribute('aria-hidden','true');
  signal.innerHTML = `<div class="bar"></div><div class="bar"></div><div class="bar"></div><div class="bar"></div>`;

  bottom.appendChild(meta);
  bottom.appendChild(actions);
  bottom.appendChild(signal);

  hud.appendChild(top);
  hud.appendChild(bottom);

  // Error plate
  const plate = document.createElement('div');
  plate.className = 'plate';
  plate.innerHTML = `
    <div class="plateInner">
      <div class="title">SIGNAL ERROR</div>
      <div class="msg" id="err-${i}">This stream may be offline or has embedding disabled.</div>
      <div class="row">
        <button class="btn" id="errSwap-${i}">SWAP</button>
        <a class="btn" id="errYT-${i}" target="_blank" rel="noreferrer noopener">OPEN YT</a>
      </div>
    </div>
  `;

  crt.appendChild(wrap);
  crt.appendChild(roll);
  crt.appendChild(hud);
  crt.appendChild(plate);
  tile.appendChild(crt);

  const nameEl = badge.querySelector(`#name-${i}`);

  return { tileEl: tile, nameEl, playerHostId: hostId, swapBtn, starSelect, fullBtn, pickSelect, muteBtn, ytA, plate, camLabel: cam };
}

function setTileLabel(t, libIndex){
  const item = LIB[libIndex];
  t.nameEl.textContent = item ? item.name : '--';
  const id = item?.id;
  if (id) {
    t.ytA.href = ytWatchLink(id);
    const errYT = t.tileEl.querySelector(`#errYT-${t._idx}`);
    if (errYT) errYT.href = ytWatchLink(id);
  }
}

function populateTileSelect(t){
  const sel = t.pickSelect;
  sel.innerHTML = '';
  LIB.forEach((item, idx)=>{
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = item.name;
    sel.appendChild(opt);
  });
  sel.value = String(t.libIndex ?? 0);
}

function updateAllSelects(){
  tiles.forEach((t)=>populateTileSelect(t));
}

function populateStarSelect(t){
  const sel = t.starSelect;
  sel.innerHTML = '';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'ADD →';
  sel.appendChild(placeholder);

  if (!CUSTOM_LIBRARIES.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No custom libraries';
    sel.appendChild(opt);
    sel.disabled = true;
    return;
  }

  CUSTOM_LIBRARIES.forEach((lib)=>{
    const opt = document.createElement('option');
    opt.value = lib.id;
    opt.textContent = lib.name;
    sel.appendChild(opt);
  });
  sel.disabled = false;
  sel.value = '';
}

function renderBuiltinLibraries(){
  if (!builtinLibrarySel) return;
  builtinLibrarySel.innerHTML = '';
  BUILTIN_LIBRARIES.forEach((lib)=>{
    const opt = document.createElement('option');
    opt.value = lib.id;
    opt.textContent = lib.name;
    builtinLibrarySel.appendChild(opt);
  });
  if (ACTIVE_BUILTIN_ID) builtinLibrarySel.value = ACTIVE_BUILTIN_ID;
}

function loadCustomLibraries(){
  const raw = localStorage.getItem(LS_CUSTOM_KEY);
  if (!raw) return [];
  try{
    const parsed = JSON.parse(raw);
    const libs = Array.isArray(parsed) ? parsed : parsed?.libraries;
    return (libs || []).map((lib, idx)=>{
      const id = String(lib?.id || `custom-${idx}`).trim() || `custom-${idx}`;
      const name = String(lib?.name || id).trim() || id;
      const items = normalizeLibrary(lib?.items || []);
      return { id, name, items };
    }).filter(l => l.items.length);
  } catch {
    return [];
  }
}

function saveCustomLibraries(){
  localStorage.setItem(LS_CUSTOM_KEY, JSON.stringify({ libraries: CUSTOM_LIBRARIES }));
}

function loadActiveSource(){
  const raw = localStorage.getItem(LS_ACTIVE_KEY);
  if (!raw) return null;
  try{
    const parsed = JSON.parse(raw);
    if (!parsed?.type || !parsed?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveActiveSource(source){
  localStorage.setItem(LS_ACTIVE_KEY, JSON.stringify(source));
}

function renderCustomLibraries(){
  if (!customLibrarySel) return;
  customLibrarySel.innerHTML = '';
  if (!CUSTOM_LIBRARIES.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No custom libraries';
    customLibrarySel.appendChild(opt);
    customLibrarySel.disabled = true;
    if (loadCustomLibraryBtn) loadCustomLibraryBtn.disabled = true;
    if (deleteCustomLibraryBtn) deleteCustomLibraryBtn.disabled = true;
    tiles.forEach((t)=>populateStarSelect(t));
    return;
  }
  CUSTOM_LIBRARIES.forEach((lib)=>{
    const opt = document.createElement('option');
    opt.value = lib.id;
    opt.textContent = lib.name;
    customLibrarySel.appendChild(opt);
  });
  customLibrarySel.disabled = false;
  if (loadCustomLibraryBtn) loadCustomLibraryBtn.disabled = false;
  if (deleteCustomLibraryBtn) deleteCustomLibraryBtn.disabled = false;

  if (ACTIVE_SOURCE?.type === 'custom') {
    customLibrarySel.value = ACTIVE_SOURCE.id;
  }
  tiles.forEach((t)=>populateStarSelect(t));
}

function showError(t, msg){
  const errEl = t.tileEl.querySelector(`#err-${t._idx}`);
  if (errEl) errEl.textContent = msg;
  t.plate.style.display = 'flex';
}

function hideError(t){
  t.plate.style.display = 'none';
}

function nextIndex(cur){
  if (!LIB.length) return 0;
  return (cur + 1) % LIB.length;
}

function randomIndex(cur){
  if (!LIB.length) return 0;
  if (LIB.length === 1) return cur;
  let idx = cur;
  while (idx === cur) idx = Math.floor(Math.random() * LIB.length);
  return idx;
}

function ensureLibraryNotEmpty(){
  if (!LIB.length && DEFAULT_LIBRARY.length) {
    LIB = DEFAULT_LIBRARY.slice();
    saveLibrary(LIB);
  }
}

function rebuildGrid(count){
  ensureLibraryNotEmpty();
  applyGridLayout(count);

  // Capture old states
  const old = tiles.map(t => ({ libIndex: t.libIndex ?? 0, isMuted: t.isMuted ?? true }));

  // Destroy old players
  for (const t of tiles) {
    try { t.player?.destroy?.(); } catch {}
  }
  tiles = [];
  grid.innerHTML = '';

  for (let i=0; i<count; i++) {
    const t = makeTile(i);
    t._idx = i;

    // Seed each tile with a different stream (wrap through library)
    const seed = old[i]?.libIndex ?? (i % LIB.length);
    t.libIndex = seed;
    t.isMuted = old[i]?.isMuted ?? true;

    setTileLabel(t, t.libIndex);

    // Hook buttons
    t.swapBtn.addEventListener('click', (e)=>{
      e.preventDefault(); e.stopPropagation();
      swapTile(t);
    });

    t.muteBtn.addEventListener('click', (e)=>{
      e.preventDefault(); e.stopPropagation();
      toggleMute(t);
    });

    t.starSelect.addEventListener('change', ()=>{
      const id = t.starSelect.value;
      if (!id) return;
      const item = LIB[t.libIndex];
      addStreamToCustomLibrary(id, item);
      t.starSelect.value = '';
    });

    t.fullBtn.addEventListener('click', (e)=>{
      e.preventDefault(); e.stopPropagation();
      openFullscreen(t);
    });

    t.pickSelect.addEventListener('change', ()=>{
      const idx = Number(t.pickSelect.value);
      if (!Number.isFinite(idx)) return;
      setTileIndex(t, idx);
    });

    t.tileEl.addEventListener('mouseenter', ()=>{
      t.tileEl.classList.add('hovered');
      if (!hoverUnmute.checked) return;
      t.isMuted = false;
      try { t.player?.unMute?.(); } catch {}
      t.muteBtn.textContent = 'MUTE';
    });

    t.tileEl.addEventListener('mouseleave', ()=>{
      t.tileEl.classList.remove('hovered');
      if (!hoverUnmute.checked) return;
      t.isMuted = true;
      try { t.player?.mute?.(); } catch {}
      t.muteBtn.textContent = 'UNMUTE';
    });

    const errSwap = t.tileEl.querySelector(`#errSwap-${i}`);
    if (errSwap) errSwap.addEventListener('click', (e)=>{
      e.preventDefault(); e.stopPropagation();
      swapTile(t);
    });

    grid.appendChild(t.tileEl);
    tiles.push(t);
    populateTileSelect(t);
    populateStarSelect(t);
  }

  if (ytReady) initPlayers();
}

// -----------------------------
// YouTube Player API integration
// -----------------------------

function initPlayers(){
  ensureLibraryNotEmpty();
  for (const t of tiles) {
    const item = LIB[t.libIndex];
    const videoId = item?.id;
    if (!videoId) continue;

    // Destroy if exists
    try { t.player?.destroy?.(); } catch {}
    hideError(t);

    t.player = new YT.Player(t.playerHostId, {
      videoId,
      playerVars: {
        autoplay: 0,
        mute: 1,
        controls: 0,
        modestbranding: 1,
        rel: 0,
        playsinline: 1,
        ...(isHttp && origin ? { origin } : {}),
      },
      events: {
        onReady: () => {
          // enforce initial mute state
          try {
            if (t.isMuted) { t.player.mute(); t.muteBtn.textContent = 'UNMUTE'; }
            else { t.player.unMute(); t.muteBtn.textContent = 'MUTE'; }
          } catch {}
        },
        onError: (ev) => {
          // Common: 101/150 = embedding disabled.
          const code = ev?.data;
          const msg = (code === 101 || code === 150)
            ? 'Embedding disabled by the video owner. Hit SWAP or open on YouTube.'
            : `Playback error (code ${code}). Hit SWAP or open on YouTube.`;
          showError(t, msg);
        }
      }
    });
  }
}

function setTileIndex(t, idx){
  ensureLibraryNotEmpty();
  t.libIndex = idx;
  const item = LIB[t.libIndex];
  setTileLabel(t, t.libIndex);
  hideError(t);
  if (t.pickSelect) t.pickSelect.value = String(t.libIndex);

  if (!t.player || !item?.id) {
    if (ytReady) initPlayers();
    return;
  }

  try {
    t.player.loadVideoById(item.id);
    if (t.isMuted) { t.player.mute(); t.muteBtn.textContent = 'UNMUTE'; }
    else { t.player.unMute(); t.muteBtn.textContent = 'MUTE'; }
  } catch {
    try { t.player.destroy(); } catch {}
    t.player = null;
    if (ytReady) initPlayers();
  }
}

function swapTile(t){
  ensureLibraryNotEmpty();
  setTileIndex(t, randomIndex(t.libIndex));
}

function toggleMute(t){
  // If user clicks mute/unmute, that's a user gesture—good for browsers.
  t.isMuted = !t.isMuted;
  try {
    if (t.isMuted) {
      t.player?.mute?.();
      t.muteBtn.textContent = 'UNMUTE';
    } else {
      t.player?.unMute?.();
      t.muteBtn.textContent = 'MUTE';
    }
  } catch {
    // If player isn't ready yet, just flip label; onReady will enforce.
    t.muteBtn.textContent = t.isMuted ? 'UNMUTE' : 'MUTE';
  }
}

// YouTube API callback
window.onYouTubeIframeAPIReady = () => {
  ytReady = true;
  libReady.then(()=>initPlayers());
};

// -----------------------------
// Header controls
// -----------------------------

function applyFilter(mode){
  const root = document.documentElement;
  if (mode === 'green') {
    root.style.setProperty('--video-filter', 'grayscale(1) contrast(1.12) brightness(.85) sepia(1) hue-rotate(85deg) saturate(2.0)');
  } else if (mode === 'bw') {
    root.style.setProperty('--video-filter', 'grayscale(1) contrast(1.15) brightness(.9)');
  } else {
    // color
    root.style.setProperty('--video-filter', 'contrast(1.06) brightness(.95)');
  }
}

filterSel.addEventListener('change', ()=>{
  applyFilter(filterSel.value);
});

intensity.addEventListener('input', ()=>{
  const val = Number(intensity.value) / 100;
  document.documentElement.style.setProperty('--video-opacity', String(val));
});

streamCountSel.addEventListener('change', ()=>{
  const n = Number(streamCountSel.value);
  rebuildGrid(n);
});

let isFill = false;
function applyFitMode(){
  document.body.classList.toggle('fill-mode', isFill);
  fitToggleBtn.textContent = isFill ? 'FILL' : 'FIT';
}

fitToggleBtn.addEventListener('click', ()=>{
  isFill = !isFill;
  applyFitMode();
});

playAllBtn.addEventListener('click', ()=>{
  tiles.forEach((t)=>{
    try {
      t.player?.playVideo?.();
    } catch {}
  });
});

// -----------------------------
// Library modal + persistence
// -----------------------------

function renderLibrary(){
  libraryList.innerHTML = '';
  if (!LIB.length) {
    libraryList.innerHTML = '<div style="opacity:.7; font-size:12px;">No streams in library.</div>';
    return;
  }

  LIB.forEach((s, idx)=>{
    const div = document.createElement('div');
    div.className = 'item';

    const left = document.createElement('div');
    left.className = 'left';

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = s.name;

    const url = document.createElement('div');
    url.className = 'url';
    url.textContent = s.url;

    const tags = document.createElement('div');
    tags.className = 'tags';
    tags.textContent = `ID: ${s.id} • INDEX: ${idx}`;

    left.appendChild(name);
    left.appendChild(url);
    left.appendChild(tags);

    const right = document.createElement('div');
    right.style.display = 'flex';
    right.style.flexDirection = 'column';
    right.style.gap = '8px';

    const open = document.createElement('a');
    open.className = 'btn';
    open.href = ytWatchLink(s.id);
    open.target = '_blank';
    open.rel = 'noreferrer noopener';
    open.textContent = 'OPEN';

    const del = document.createElement('button');
    del.className = 'btn';
    del.textContent = 'DELETE';
    del.addEventListener('click', ()=>{
      LIB.splice(idx, 1);
      saveLibrary(LIB);
      renderLibrary();
      updateAllSelects();
      // Keep tiles valid
      tiles.forEach(t => { if (t.libIndex >= LIB.length) t.libIndex = 0; setTileLabel(t, t.libIndex); });
    });

    right.appendChild(open);
    right.appendChild(del);

    div.appendChild(left);
    div.appendChild(right);
    libraryList.appendChild(div);
  });
}

function openLibrary(){
  modalBackdrop.classList.add('open');
  modalBackdrop.setAttribute('aria-hidden', 'false');
  renderBuiltinLibraries();
  renderCustomLibraries();
  renderLibrary();
}

function closeLibrary(){
  modalBackdrop.classList.remove('open');
  modalBackdrop.setAttribute('aria-hidden', 'true');
}

openLibraryBtn.addEventListener('click', openLibrary);
closeLibraryBtn.addEventListener('click', closeLibrary);
modalBackdrop.addEventListener('click', (e)=>{
  if (e.target === modalBackdrop) closeLibrary();
});
fullBackdrop.addEventListener('click', (e)=>{
  if (e.target === fullBackdrop) closeFullscreen();
});
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape') closeFullscreen();
});

loadLibraryBtn.addEventListener('click', ()=>{
  const id = builtinLibrarySel?.value;
  const lib = BUILTIN_LIBRARIES.find(l => l.id === id);
  if (!lib) return;
  ACTIVE_BUILTIN_ID = lib.id;
  ACTIVE_SOURCE = { type: 'builtin', id: lib.id };
  saveActiveSource(ACTIVE_SOURCE);
  LIB = lib.items.slice();
  saveLibrary(LIB);
  renderLibrary();
  // Refresh tiles to spread across the new library
  tiles.forEach((t,i)=>{ t.libIndex = i % LIB.length; setTileLabel(t, t.libIndex); if (t.pickSelect) t.pickSelect.value = String(t.libIndex); });
  updateAllSelects();
  if (ytReady) initPlayers();
});

loadCustomLibraryBtn.addEventListener('click', ()=>{
  const id = customLibrarySel?.value;
  const lib = CUSTOM_LIBRARIES.find(l => l.id === id);
  if (!lib) return;
  ACTIVE_SOURCE = { type: 'custom', id: lib.id };
  saveActiveSource(ACTIVE_SOURCE);
  LIB = lib.items.slice();
  saveLibrary(LIB);
  renderLibrary();
  tiles.forEach((t,i)=>{ t.libIndex = i % LIB.length; setTileLabel(t, t.libIndex); if (t.pickSelect) t.pickSelect.value = String(t.libIndex); });
  updateAllSelects();
  if (ytReady) initPlayers();
});

deleteCustomLibraryBtn.addEventListener('click', ()=>{
  const id = customLibrarySel?.value;
  if (!id) return;
  CUSTOM_LIBRARIES = CUSTOM_LIBRARIES.filter(l => l.id !== id);
  saveCustomLibraries();
  if (ACTIVE_SOURCE?.type === 'custom' && ACTIVE_SOURCE.id === id) {
    ACTIVE_SOURCE = { type: 'builtin', id: ACTIVE_BUILTIN_ID };
    saveActiveSource(ACTIVE_SOURCE);
  }
  renderCustomLibraries();
});

addStreamBtn.addEventListener('click', ()=>{
  const name = (newName.value || '').trim() || 'Untitled Stream';
  const url = (newUrl.value || '').trim();
  const id = parseYouTubeId(url);
  if (!id) {
    alert('Could not parse a YouTube video ID from that URL.');
    return;
  }
  if (LIB.some(s => s.id === id)) {
    alert('That stream is already in your library.');
    return;
  }
  LIB.push({ name, url, id });
  saveLibrary(LIB);
  newName.value = '';
  newUrl.value = '';
  renderLibrary();
  updateAllSelects();
});

exportBtn.addEventListener('click', ()=>{
  const currentName = (() => {
    if (ACTIVE_SOURCE?.type === 'custom') {
      return CUSTOM_LIBRARIES.find(l => l.id === ACTIVE_SOURCE.id)?.name || 'Current Library';
    }
    if (ACTIVE_SOURCE?.type === 'builtin') {
      return BUILTIN_LIBRARIES.find(l => l.id === ACTIVE_SOURCE.id)?.name || 'Current Library';
    }
    return 'Current Library';
  })();
  const currentId = (ACTIVE_SOURCE?.id) || `local-${Date.now().toString(36)}`;
  libraryJson.value = JSON.stringify({
    id: currentId,
    name: currentName,
    items: LIB.map(({name,url}) => ({name,url}))
  }, null, 2);
});

importBtn.addEventListener('click', ()=>{
  try {
    const parsed = JSON.parse(libraryJson.value);
    const items = Array.isArray(parsed) ? parsed : parsed?.items;
    const incoming = normalizeLibrary(items);
    if (!incoming.length) throw new Error('No valid streams found.');

    const parsedName = (!Array.isArray(parsed) && typeof parsed?.name === 'string') ? parsed.name : '';
    const name = (libraryName?.value || '').trim() || parsedName.trim() || `Custom Library ${new Date().toLocaleString()}`;
    const parsedId = (!Array.isArray(parsed) && typeof parsed?.id === 'string') ? parsed.id : '';
    let id = parsedId.trim() || `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`;
    if (CUSTOM_LIBRARIES.some(l => l.id === id)) {
      id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`;
    }
    const newLib = { id, name, items: incoming };

    CUSTOM_LIBRARIES.push(newLib);
    saveCustomLibraries();
    ACTIVE_SOURCE = { type: 'custom', id };
    saveActiveSource(ACTIVE_SOURCE);

    LIB = incoming.slice();
    saveLibrary(LIB);

    if (libraryName) libraryName.value = '';
    renderCustomLibraries();
    renderLibrary();
    updateAllSelects();
    if (ytReady) initPlayers();
  } catch (e) {
    alert('Import failed: ' + (e?.message || 'Invalid JSON'));
  }
});

// -----------------------------
// Clock overlay
// -----------------------------

function pad(n){return String(n).padStart(2,'0')}
function tick(){
  const d = new Date();
  const hh = pad(d.getHours());
  const mm = pad(d.getMinutes());
  const ss = pad(d.getSeconds());
  document.getElementById('clock').textContent = `${hh}:${mm}:${ss}`;
  for (let i=0; i<tiles.length; i++) {
    const el = document.getElementById(`t${i}`);
    if (el) el.textContent = `${hh}:${mm}:${ss}`;
  }
}
tick();
setInterval(tick, 1000);

// If opened as file://, YouTube embeds often fail.
if (location.protocol === 'file:') {
  const hint = document.getElementById('hint');
  if (hint) {
    hint.textContent = 'You opened this as file://. Serve from localhost to avoid YouTube embed errors (e.g. `python3 -m http.server 8000`).';
  }
}

// Init
applyFilter(filterSel.value);
document.documentElement.style.setProperty('--video-opacity', String(Number(intensity.value) / 100));
applyFitMode();
initLibrary().then(()=>{
  rebuildGrid(Number(streamCountSel.value));
  if (ytReady) initPlayers();
});


// -----------------------------
// UI fade on idle
// -----------------------------
let uiTimer;
function showUI(){
  document.body.classList.remove('ui-hidden');
}
function scheduleHideUI(){
  clearTimeout(uiTimer);
  uiTimer = setTimeout(()=>{
    if (modalBackdrop.classList.contains('open')) return;
    document.body.classList.add('ui-hidden');
  }, 2500);
}
document.addEventListener('mousemove', ()=>{
  showUI();
  scheduleHideUI();
}, { passive: true });
document.addEventListener('touchstart', ()=>{
  showUI();
  scheduleHideUI();
}, { passive: true });
scheduleHideUI();
