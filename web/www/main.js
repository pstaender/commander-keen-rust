// Commander Keen in the browser: the page side.
//
// The game runs in a web worker (worker.js, the WebAssembly build of the
// Rust port) and shares three buffers with this page (layout in
// src/engine/sys_web.rs, sizes and indexes from `layout()`):
//   control  keyboard events, gamepad states, the size of the game area
//   frame    the picture (RGBA), drawn here on every animation frame
//   audio    sound samples, played by an AudioWorklet (audio.js)
// The data files, saved games and config.txt are kept in IndexedDB.

const $ = (id) => document.getElementById(id);
const canvas = $('screen');
const ctx2d = canvas.getContext('2d', { alpha: false });
const overlay = $('overlay');
const params = new URLSearchParams(location.search);
const padDebug = params.has('paddebug');

function show(html) {
  overlay.innerHTML = html;
  overlay.hidden = false;
}

function fail(msg) {
  show(`<h1>Commander Keen</h1><p class="error">${escapeHtml(msg)}</p>`);
  throw new Error(msg);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 4000);
}

// --- cross-origin isolation (SharedArrayBuffer) ----------------------------

if (!self.crossOriginIsolated) {
  if ('serviceWorker' in navigator && !sessionStorage.getItem('keen-coi-reload')) {
    // no COOP/COEP headers from the server: a service worker adds them
    sessionStorage.setItem('keen-coi-reload', '1');
    await navigator.serviceWorker.register('coi-sw.js');
    await navigator.serviceWorker.ready;
    location.reload();
    await new Promise(() => {});
  }
  fail(
    'This page needs SharedArrayBuffer, which browsers only allow on a cross-origin isolated page ' +
      '(served with "Cross-Origin-Opener-Policy: same-origin" and "Cross-Origin-Embedder-Policy: require-corp", ' +
      'over https or from localhost). web/serve.mjs serves it that way.',
  );
}
sessionStorage.removeItem('keen-coi-reload');

// --- storage (IndexedDB): k<episode>/d/<data file>, k<episode>/w/<written file> ---

const db = await new Promise((resolve, reject) => {
  const r = indexedDB.open('commander-keen', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
}).catch(() => null);

function idb(mode, f) {
  if (!db) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const r = f(tx.objectStore('files'));
    tx.oncomplete = () => resolve(r && r.result);
    tx.onerror = () => reject(tx.error);
  });
}
const idbPut = (k, v) => idb('readwrite', (s) => s.put(v, k));
const idbDelete = (k) => idb('readwrite', (s) => s.delete(k));
async function idbPrefix(prefix) {
  const range = IDBKeyRange.bound(prefix, prefix + '￿');
  const [keys, values] = await Promise.all([
    idb('readonly', (s) => s.getAllKeys(range)),
    idb('readonly', (s) => s.getAll(range)),
  ]);
  const m = new Map();
  (keys || []).forEach((k, i) => m.set(k.slice(prefix.length), new Uint8Array(values[i])));
  return m;
}

// --- the worker ---------------------------------------------------------

const worker = new Worker('worker.js', { type: 'module' });
const L = await new Promise((resolve) => {
  worker.onmessage = (e) => e.data.type === 'ready' && resolve(e.data.layout);
  worker.onerror = (e) => fail(`The game could not be loaded (${e.message || 'worker error'}). Was web/build.sh run?`);
});

// --- data files -----------------------------------------------------------

const EPISODES = [4, 5, 6];
const TITLES = {
  4: 'Commander Keen 4: Secret of the Oracle',
  5: 'Commander Keen 5: The Armageddon Machine',
  6: 'Commander Keen 6: Aliens Ate My Baby Sitter!',
};
const SUBTITLES = { 4: 'Secret of the Oracle', 5: 'The Armageddon Machine', 6: 'Aliens Ate My Baby Sitter!' };

/** The episode of a set of data files (by EGAGRAPH.CKn), 0 if none. */
function episodeOf(names) {
  for (const n of names) {
    const m = /^EGAGRAPH\.CK([456])$/i.exec(n);
    if (m) return Number(m[1]);
  }
  return 0;
}

/** The episode a single data file belongs to (GAMEMAPS.CK5, KEEN6C.EXE ...), 0 if unknown. */
function episodeOfFile(name) {
  const m = /\.CK([456])$/i.exec(name) || /^KEEN([456])\w*\.EXE$/i.exec(name);
  return m ? Number(m[1]) : 0;
}

async function fetchFiles(dir, names) {
  const files = new Map();
  await Promise.all(
    names.map(async (n) => {
      const f = await fetch(dir + encodeURIComponent(n));
      if (f.ok) files.set(n, new Uint8Array(await f.arrayBuffer()));
    }),
  );
  return files;
}

/**
 * Data files served next to the page (web/build.sh --data): data/files.json
 * lists them, either {"4": [names in data/k4/], ...} or [names in data/].
 */
async function servedData() {
  const out = {};
  try {
    const r = await fetch('data/files.json', { cache: 'no-cache' });
    if (!r.ok) return out;
    const list = await r.json();
    const sets = Array.isArray(list) ? [['data/', list]] : Object.entries(list).map(([ep, names]) => [`data/k${ep}/`, names]);
    for (const [dir, names] of sets) {
      const files = await fetchFiles(dir, names);
      const ep = episodeOf(files.keys());
      // (title.png: the title screen extracted by build.sh)
      if (ep) out[ep] = { ep, files, source: 'from the server', title: `${dir}title.png` };
    }
  } catch {}
  return out;
}

/** Data files stored in this browser, per episode. */
async function storedData() {
  const out = {};
  for (const ep of EPISODES) {
    const files = await idbPrefix(`k${ep}/d/`);
    if (episodeOf(files.keys()) === ep) out[ep] = { ep, files, source: 'stored in this browser' };
  }
  return out;
}

const DATA_FILE = /\.(CK[456]|EXE)$/i;
const NOT_DATA = /^(CONFIG|SAVEGAM|DEMO)/i;

/**
 * Stores picked or dropped files, sorted into episodes by their names (so a
 * folder holding several episodes adds all of them). Returns the episodes added.
 */
async function storeFiles(list) {
  const byEp = {};
  for (const f of list) {
    const name = f.name.toUpperCase();
    const ep = episodeOfFile(name);
    if (!ep || !DATA_FILE.test(name) || NOT_DATA.test(name)) continue;
    (byEp[ep] ||= new Map()).set(name, new Uint8Array(await f.arrayBuffer()));
  }
  const added = [];
  for (const [ep, files] of Object.entries(byEp)) {
    if (episodeOf(files.keys()) !== Number(ep)) continue;
    for (const [n, d] of files) await idbPut(`k${ep}/d/${n}`, d);
    added.push(Number(ep));
  }
  return added;
}

/** The files of a drop (folders included). */
async function droppedFiles(e) {
  const list = [];
  const walk = async (entry) => {
    if (entry.isFile) list.push(await new Promise((r) => entry.file(r)));
    else if (entry.isDirectory) {
      const reader = entry.createReader();
      for (;;) {
        const entries = await new Promise((r) => reader.readEntries(r));
        if (!entries.length) break;
        for (const x of entries) await walk(x);
      }
    }
  };
  const entries = [...e.dataTransfer.items].map((item) => [item.webkitGetAsEntry && item.webkitGetAsEntry(), item.getAsFile()]);
  for (const [entry, file] of entries) {
    if (entry) await walk(entry);
    else if (file) list.push(file);
  }
  return list;
}

// --- title screens (served as title.png, else rendered by the worker from the
// data files) -------------------------------------------------------------

const titleCache = new Map();
let titleId = 0;
async function servedTitle(url) {
  try {
    const r = await fetch(url);
    if (r.ok) return await createImageBitmap(await r.blob());
  } catch {}
  return null;
}
function titleImage(d) {
  if (!titleCache.has(d.files)) {
    const id = ++titleId;
    titleCache.set(
      d.files,
      (d.title ? servedTitle(d.title) : Promise.resolve(null)).then((img) => img || new Promise((resolve) => {
        const on = (e) => {
          if (e.data.type !== 'title' || e.data.id !== id) return;
          worker.removeEventListener('message', on);
          if (e.data.error) console.warn(`title screen of Keen ${d.ep}:`, e.data.error);
          resolve(e.data.rgba ? new ImageData(new Uint8ClampedArray(e.data.rgba.buffer), 320, 200) : null);
        };
        worker.addEventListener('message', on);
        worker.postMessage({ type: 'title', id, files: [...d.files] });
      })),
    );
  }
  return titleCache.get(d.files);
}

// --- the episode menu: a click on a title screen starts that episode --------
// (a click or key press is needed anyway: browsers only play sound after one)

function chooseEpisode(available, want, message) {
  const any = Object.keys(available).length > 0;
  show(`
    <h1>Commander Keen</h1>
    ${message ? `<p class="error">${escapeHtml(message)}</p>` : ''}
    <div class="episodes">
      ${EPISODES.map((ep) => {
        const d = available[ep];
        return `
        <div class="episode">
          <button class="pick${d ? '' : ' missing'}" data-ep="${ep}" title="${escapeHtml(TITLES[ep])}">
            ${d ? '<canvas width="320" height="200"></canvas>' : `<span class="none">Keen ${ep}<br><span class="small">add the game files</span></span>`}
          </button>
          <div class="name">Keen ${ep}: ${escapeHtml(SUBTITLES[ep])}</div>
          <div class="small">${d ? `files ${d.source}${d.source.includes('browser') ? ` · <a href="#" data-forget="${ep}">remove</a>` : ''}` : '&nbsp;'}</div>
        </div>`;
      }).join('')}
    </div>
    <p class="small">${any ? 'Click a title screen to play (or arrow keys and Enter). ' : ''}This needs the files of the
    original games, e.g. the shareware <b>Commander Keen 4</b>: <code>EGAGRAPH.CK4</code>, <code>GAMEMAPS.CK4</code>,
    <code>AUDIO.CK4</code> and <code>KEEN4E.EXE</code>.</p>
    <p>
      <label class="button">Choose a game folder<input id="pick-dir" type="file" webkitdirectory hidden></label>
      <label class="button">Choose files<input id="pick-files" type="file" multiple hidden></label>
    </p>
    <p class="small">…or drop them here (a folder with several episodes adds all of them). They stay in this browser
    (nothing is uploaded).<br>Keyboard as in the original (arrows, Ctrl jump, Alt pogo, Space fire, F1 help).
    Gamepads: press a button to connect one. F11 or a double click: fullscreen.</p>`);

  for (const ep of EPISODES) {
    const d = available[ep];
    if (!d) continue;
    const c = overlay.querySelector(`.pick[data-ep="${ep}"] canvas`);
    titleImage(d).then((img) => {
      if (img instanceof ImageData) c.getContext('2d').putImageData(img, 0, 0);
      else if (img) c.getContext('2d').drawImage(img, 0, 0, 320, 200);
      else c.replaceWith(Object.assign(document.createElement('span'), { className: 'none', textContent: `Keen ${ep}` }));
    });
  }

  return new Promise((resolve) => {
    const done = (v) => {
      removeEventListener('keydown', key);
      overlay.ondragover = overlay.ondrop = null;
      resolve(v);
    };
    const add = async (list) => {
      const added = await storeFiles(list);
      const stored = await storedData();
      done(
        chooseEpisode(
          { ...stored, ...servedOnly },
          added[0] || want,
          added.length ? '' : 'No complete set of Keen 4, 5 or 6 files (EGAGRAPH.CKn and the others) among those.',
        ),
      );
    };
    const picks = [...overlay.querySelectorAll('.pick')];
    for (const b of picks) {
      const ep = Number(b.dataset.ep);
      b.onclick = () => (available[ep] ? done(available[ep]) : $('pick-dir').click());
    }
    for (const a of overlay.querySelectorAll('[data-forget]')) {
      a.onclick = async (e) => {
        e.preventDefault();
        const ep = Number(a.dataset.forget);
        for (const n of available[ep].files.keys()) await idbDelete(`k${ep}/d/${n}`);
        const rest = { ...available };
        delete rest[ep];
        done(chooseEpisode({ ...rest, ...servedOnly }, want));
      };
    }
    $('pick-dir').onchange = (e) => add(e.target.files);
    $('pick-files').onchange = (e) => add(e.target.files);
    overlay.ondragover = (e) => e.preventDefault();
    overlay.ondrop = async (e) => {
      e.preventDefault();
      add(await droppedFiles(e));
    };
    // arrow keys move between the title screens, 4/5/6 start an episode
    const key = (e) => {
      const i = picks.indexOf(document.activeElement);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const n = i < 0 ? 0 : (i + (e.key === 'ArrowRight' ? 1 : picks.length - 1)) % picks.length;
        picks[n].focus();
      } else if (available[Number(e.key)]) {
        e.preventDefault();
        done(available[Number(e.key)]);
      }
    };
    addEventListener('keydown', key);
    const first = available[want] ? want : EPISODES.find((ep) => available[ep]);
    (picks[EPISODES.indexOf(first)] || picks[0]).focus();
  });
}

const servedOnly = await servedData();
const data = await chooseEpisode({ ...(await storedData()), ...servedOnly }, Number(params.get('ep')) || 0);
document.title = TITLES[data.ep];
overlay.hidden = true;

const ctrlSab = new SharedArrayBuffer(L.CONTROL_BYTES);
const frameSab = new SharedArrayBuffer(L.FRAME_BYTES);
const audioSab = new SharedArrayBuffer(L.AUDIO_BYTES);
const ctrl = new Int32Array(ctrlSab);
const ctrlF = new Float32Array(ctrlSab);
const frameHdr = new Int32Array(frameSab, 0, 16);

// sound
let audioCtx = null;
try {
  try {
    audioCtx = new AudioContext({ sampleRate: L.SAMPLE_RATE, latencyHint: 'interactive' });
  } catch {
    audioCtx = new AudioContext();
  }
  await audioCtx.audioWorklet.addModule('audio.js');
  const node = new AudioWorkletNode(audioCtx, 'keen-audio', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    processorOptions: { sab: audioSab, L, ahead: L.A_AHEAD },
  });
  node.connect(audioCtx.destination);
  if (audioCtx.sampleRate !== L.SAMPLE_RATE) console.warn(`audio runs at ${audioCtx.sampleRate} Hz, the game renders ${L.SAMPLE_RATE} Hz`);
} catch (err) {
  console.warn('no sound:', err);
}
const resumeAudio = () => audioCtx && audioCtx.state !== 'running' && audioCtx.resume();
resumeAudio();
addEventListener('pointerdown', resumeAudio);

// saved games and config.txt of this episode
const prefixW = `k${data.ep}/w/`;
const written = await idbPrefix(prefixW);
const files = [...data.files, ...written];

const args = [];
for (const [k, v] of params) {
  if (k === 'ep' || k === 'paddebug') continue;
  args.push(`--${k}`);
  if (v) args.push(v);
}

// (writes still running, awaited before the page reloads after quitting)
const storing = new Set();
const store = (p) => {
  storing.add(p);
  p.catch(() => {}).finally(() => storing.delete(p));
};

worker.onmessage = async (e) => {
  const m = e.data;
  switch (m.type) {
    case 'write':
      if (/^screenshots\//.test(m.path) || /^DEMO\d\./i.test(m.path)) download(m.path.split('/').pop(), m.data);
      if (!/^screenshots\//.test(m.path)) store(idbPut(prefixW + m.path, m.data));
      break;
    case 'remove':
      store(idbDelete(prefixW + m.path));
      break;
    case 'quit': {
      // back to the episode menu (a fresh page: new worker and buffers),
      // with the episode just played selected
      if (audioCtx) audioCtx.close();
      show('<p>Loading…</p>');
      await Promise.allSettled([...storing]);
      const url = new URL(location.href);
      url.searchParams.set('ep', data.ep);
      location.replace(url);
      break;
    }
    case 'error':
      fail(m.path);
  }
};
worker.postMessage({ type: 'start', ctrl: ctrlSab, frame: frameSab, audio: audioSab, files, args });

function download(name, bytes) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Saved ${name}`);
}

// --- keyboard -----------------------------------------------------------

const held = new Set();
function sendKey(sc, down, repeat) {
  const w = Atomics.load(ctrl, L.C_KEY_WRITE);
  Atomics.store(ctrl, L.C_KEYS + ((w >>> 0) % L.KEY_RING), sc | (down ? 0x100 : 0) | (repeat ? 0x200 : 0));
  Atomics.store(ctrl, L.C_KEY_WRITE, (w + 1) | 0);
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

addEventListener('keydown', (e) => {
  resumeAudio();
  if (e.code === 'F11') {
    e.preventDefault();
    if (!e.repeat) toggleFullscreen();
    return;
  }
  if (e.metaKey) return; // the browser's shortcuts (Cmd+R, Cmd+Q ...)
  if (e.code === 'Pause') {
    Atomics.store(ctrl, L.C_PAUSE, 1);
    e.preventDefault();
    return;
  }
  const sc = L.keys[e.code];
  if (!sc) return;
  e.preventDefault();
  held.add(sc);
  sendKey(sc, true, e.repeat);
});
addEventListener('keyup', (e) => {
  const sc = L.keys[e.code];
  if (!sc) return;
  e.preventDefault();
  held.delete(sc);
  sendKey(sc, false, false);
});
// keys held while the page loses the focus never see their key up
addEventListener('blur', () => {
  for (const sc of held) sendKey(sc, false, false);
  held.clear();
});
canvas.addEventListener('dblclick', toggleFullscreen);
document.addEventListener('fullscreenchange', () => Atomics.store(ctrl, L.C_FULLSCREEN, document.fullscreenElement ? 1 : 0));

// the mouse pointer hides over the game
let pointerTimer = 0;
addEventListener('pointermove', () => {
  document.body.classList.remove('nocursor');
  clearTimeout(pointerTimer);
  pointerTimer = setTimeout(() => document.body.classList.add('nocursor'), 1500);
});

// --- gamepads (only the page can read them) --------------------------------

addEventListener('gamepadconnected', (e) => {
  const p = e.gamepad;
  toast(`Gamepad connected: ${p.id}${p.mapping === 'standard' ? '' : ' (no standard mapping: set up its buttons in CONFIGURE > USE GAMEPAD)'}`);
  if (padDebug) console.log('gamepad', p.index, p.id, 'mapping:', p.mapping || 'none', 'buttons:', p.buttons.length, 'axes:', p.axes.length);
});
addEventListener('gamepaddisconnected', (e) => toast(`Gamepad disconnected: ${e.gamepad.id}`));

const padLast = [];
function pollPads() {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected) : [];
  for (let k = 0; k < L.PAD_SLOTS; k++) {
    const b = L.C_PADS + k * L.PAD_STRIDE;
    const p = pads[k];
    if (!p) {
      ctrl[b] = 0;
      continue;
    }
    let mask = 0;
    p.buttons.forEach((btn, i) => {
      if (i < 32 && (btn.pressed || btn.value > 0.5)) mask |= 1 << i;
    });
    const naxes = Math.min(p.axes.length, L.PAD_MAX_AXES);
    for (let i = 0; i < naxes; i++) ctrlF[b + L.PAD_AXES_AT + i] = p.axes[i];
    ctrl[b + 1] = p.mapping === 'standard' ? 1 : 0;
    ctrl[b + 2] = p.buttons.length;
    ctrl[b + 3] = naxes;
    ctrl[b + 4] = mask;
    ctrl[b] = 1;
    if (padDebug) {
      const s = `buttons ${(mask >>> 0).toString(2)} axes ${p.axes.map((v) => v.toFixed(2)).join(' ')}`;
      if (s !== padLast[k]) console.log(`pad ${k} (${p.id}): ${s}`);
      padLast[k] = s;
    }
  }
}

// --- picture --------------------------------------------------------------

let image = null;
let lastSeq = -1;
let border = -1;
let shape = '';

function layoutCanvas() {
  Atomics.store(ctrl, L.C_AREA_W, innerWidth);
  Atomics.store(ctrl, L.C_AREA_H, innerHeight);
  const dw = Atomics.load(frameHdr, L.F_DISP_W);
  const dh = Atomics.load(frameHdr, L.F_DISP_H);
  if (!dw || !dh) return;
  const s = `${dw}x${dh} ${innerWidth}x${innerHeight}`;
  if (s === shape) return;
  shape = s;
  // fit the display shape (4:3 correction included) into the window
  const scale = Math.min(innerWidth / dw, innerHeight / dh);
  canvas.style.width = `${Math.round(dw * scale)}px`;
  canvas.style.height = `${Math.round(dh * scale)}px`;
}
addEventListener('resize', layoutCanvas);
layoutCanvas();

function drawFrame() {
  const seq = Atomics.load(frameHdr, L.F_SEQ);
  if (seq === lastSeq || seq & 1) return;
  const w = frameHdr[L.F_W];
  const h = frameHdr[L.F_H];
  if (!w || !h) return;
  if (!image || image.width !== w || image.height !== h) {
    image = new ImageData(w, h);
    canvas.width = w;
    canvas.height = h;
  }
  image.data.set(new Uint8Array(frameSab, L.F_PIXELS, w * h * 4));
  // written meanwhile: take the next one
  if (Atomics.load(frameHdr, L.F_SEQ) !== seq) return;
  lastSeq = seq;
  ctx2d.putImageData(image, 0, 0);
  const b = frameHdr[L.F_BORDER];
  if (b !== border) {
    border = b;
    document.body.style.background = `#${(b & 0xffffff).toString(16).padStart(6, '0')}`;
  }
  layoutCanvas();
}

function tick() {
  pollPads();
  drawFrame();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
// (animation frames stop in a hidden tab, the gamepads are read anyway)
setInterval(() => document.hidden && pollPads(), 50);
