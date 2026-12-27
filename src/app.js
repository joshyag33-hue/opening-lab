// ===================================================================
// Opening Lab — app code
// ===================================================================
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fenKey = f => f.split(' ').slice(0, 4).join(' ');
const stm = f => f.split(' ')[1];
const fullmove = f => +f.split(' ')[5] || 1;
const isUci = s => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(s);
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

function tryMove(fen, mv) {
  try {
    const c = new Chess(fen);
    let m;
    if (typeof mv === 'string' && isUci(mv)) m = c.move({ from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] || 'q' });
    else m = c.move(mv);
    if (!m) return null;
    return { san: m.san, uci: m.from + m.to + (m.promotion || ''), from: m.from, to: m.to, fen: c.fen(), color: m.color };
  } catch (e) { return null; }
}
function pvToSan(fen, pv, max = 10) {
  const out = []; let f = fen;
  for (const u of pv.slice(0, max)) { const m = tryMove(f, u); if (!m) break; out.push({ san: m.san, fenBefore: f }); f = m.fen; }
  return out.map((x, i) => {
    const n = fullmove(x.fenBefore), s = stm(x.fenBefore);
    return (s === 'w' ? n + '.' : (i === 0 ? n + '…' : '')) + x.san;
  }).join(' ');
}
function gameStatus(fen) {
  try {
    const c = new Chess(fen);
    if (c.isCheckmate()) return { over: true, text: (c.turn() === 'w' ? 'Black' : 'White') + ' wins by checkmate', winner: c.turn() === 'w' ? 'b' : 'w' };
    if (c.isStalemate()) return { over: true, text: 'Draw by stalemate' };
    if (c.isInsufficientMaterial()) return { over: true, text: 'Draw — insufficient material' };
    if (c.isDraw()) return { over: true, text: 'Draw' };
    return { over: false, check: c.inCheck() };
  } catch (e) { return { over: false }; }
}

// ---------- toast / modal ----------
let toastT;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', ms); }
function modal(title, html, buttons = [{ label: 'Close' }]) {
  return new Promise(res => {
    const box = $('#modal-box');
    box.innerHTML = `<h2>${esc(title)}</h2><div class="mbody">${html}</div><div class="btns"></div>`;
    const bb = $('.btns', box);
    buttons.forEach(b => {
      const el = document.createElement('button'); el.textContent = b.label; if (b.cls) el.className = b.cls;
      el.onclick = async () => { if (b.onClick) { const keep = await b.onClick(box); if (keep === false) return; } close(b.value ?? b.label); };
      bb.append(el);
    });
    const close = v => { $('#modal').classList.remove('on'); res(v); };
    $('#modal').classList.add('on');
    const first = $('input,textarea', box); if (first) setTimeout(() => first.focus(), 30);
  });
}
function download(name, text, type = 'text/plain') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); toast('Copied to clipboard'); } catch (e) { toast('Copy blocked — select the text and copy manually'); } }

// ---------- Lichess connect (OAuth, PKCE) ----------
// To make "Connect Lichess" work, register the app once at lichess.org/account/oauth/app/create
// with redirect URI https://opening-lab-chess.netlify.app/ (scopes: study:read, study:write)
// and paste its client id in LICHESS_CLIENT_ID below. Until then the button explains this
// and the manual token field in Settings still works.
const LICHESS_CLIENT_ID = '';
const LICHESS_SCOPES = 'study:read study:write';
const lichessRedirectUri = () => location.origin + location.pathname;
async function lichessConnect() {
  if (!LICHESS_CLIENT_ID) { toast('Lichess connect isn\'t set up yet — the site needs a Lichess OAuth app registered for it first (one-time setup). The token field below still works.', 6000); return; }
  try {
    const rand = [...crypto.getRandomValues(new Uint8Array(48))].map(b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'[b % 66]).join('');
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rand));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem('openingLab.lichessPkce', rand);
    const u = new URL('https://lichess.org/oauth');
    u.search = new URLSearchParams({ response_type: 'code', client_id: LICHESS_CLIENT_ID, redirect_uri: lichessRedirectUri(), scope: LICHESS_SCOPES, code_challenge_method: 'S256', code_challenge: challenge });
    location.href = u.toString();
  } catch (e) { toast('Could not start Lichess connect in this browser — paste a token below instead.'); }
}
// after returning from lichess.org with ?code=... — exchange it for a token, once
async function lichessCallback() {
  const q = new URLSearchParams(location.search); const code = q.get('code');
  if (!code) return;
  const verifier = localStorage.getItem('openingLab.lichessPkce');
  localStorage.removeItem('openingLab.lichessPkce');
  history.replaceState(null, '', location.pathname);
  if (!LICHESS_CLIENT_ID || !verifier) return;
  try {
    const r = await fetch('https://lichess.org/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: LICHESS_CLIENT_ID, redirect_uri: lichessRedirectUri(), code_verifier: verifier }) });
    const j = await r.json(); if (!j.access_token) throw 0;
    Store.S.lichessToken = j.access_token; Store.save(); exCache.clear(); toast('Connected to Lichess ✓');
  } catch (e) { toast('Lichess connect failed — try again, or paste a token in Settings.'); }
}

// ---------- storage ----------
const DEFAULT_SETTINGS = { lichessToken: '', chesscomUser: '', explorerDb: 'lichess', myTc: 'all', myPeriod: 'all', myColor: 'both', ratings: [1600, 1800, 2000, 2200, 2500], speeds: ['blitz', 'rapid', 'classical'], depth: 'normal', liveDepth: 22, months: 3, showExplorer: true, showEngine: true };
// 💾 Saved files leave out each move's position (FEN) and SAN — about a third of the size — and get them back
// by replaying the moves when the app opens. Positions in memory are unchanged.
function compactFiles(F) {
  return (F || []).map(f => { if (!f?.tree?.nodes) return f; const nodes = {}; for (const [id, n] of Object.entries(f.tree.nodes)) { if (id === 'root' || !n.uci) { nodes[id] = n; continue; } const { fen, san, ...rest } = n; nodes[id] = { ...rest, z: 1 }; } return { ...f, tree: { ...f.tree, nodes } }; });
}
function inflateFiles(F) {
  for (const f of F || []) {
    const N = f?.tree?.nodes; if (!N) continue; if (!Object.values(N).some(n => n.z)) continue;
    const walk = id => { const n = N[id]; for (const c of n.children || []) { const k = N[c]; if (!k) continue; if (k.z) { const m = tryMove(n.fen, k.uci); if (m) { k.fen = m.fen; k.san = m.san; } delete k.z; } walk(c); } };
    try { walk('root'); } catch (e) { }
  }
  return F;
}
const Store = {
  key: 'openingLab.v1', data: null, ver: 0,
  load() {
    try { this.data = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch (e) { this.data = null; }
    if (!this.data) this.data = { files: [], settings: {}, games: [] };
    this.data.settings = { ...DEFAULT_SETTINGS, ...this.data.settings };
    this.data.files ||= []; inflateFiles(this.data.files); this.data.games ||= []; this.data.savedGames ||= []; this.data.dismissedPrep ||= [];
  },
  // games live in IndexedDB (much larger quota than localStorage)
  idb() { return this._db ||= new Promise((res, rej) => { try { const r = indexedDB.open('openingLab', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); },
  async loadGames() {
    try { const db = await this.idb(); const g = await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get('games'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); if (Array.isArray(g) && g.length) { this._idbHad = true; if (g.length >= this.data.games.length) this.data.games = g; } } catch (e) { }
    this.gamesVer++;
  },
  gamesVer: 0,
  async saveGames() {
    this.gamesVer++;
    try { const db = await this.idb(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(this.data.games, 'games'); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
    catch (e) { toast('Could not save games to browser storage'); }
  },
  // 💾 Storage: localStorage only gets ~5 MB, so it keeps just the small things (files, settings, progress).
  // Everything that grows with your games (Insights stats, puzzles, practice lists, saved reviews, opponent
  // checks) lives in IndexedDB like the games do. A copy of the small part goes to IndexedDB too, so even a
  // full localStorage never loses a save.
  BIG: ['gstats', 'puzCache', 'puzSeen', 'puzOwn', 'puzStats', 'oppSt', 'notebook', 'prepnb', 'egc', 'savedGames'],
  slim() { const o = { ...this.data, games: [], savedAt: Date.now(), files: compactFiles(this.data.files) }; for (const k of this.BIG) delete o[k]; return o; },
  async idbPut(pairs) { const db = await this.idb(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); const st = t.objectStore('kv'); for (const [k, v] of pairs) st.put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); },
  async idbGet(keys) { const db = await this.idb(); return new Promise((res, rej) => { const t = db.transaction('kv'); const st = t.objectStore('kv'); const out = {}; for (const k of keys) { const q = st.get(k); q.onsuccess = () => { out[k] = q.result; }; } t.oncomplete = () => res(out); t.onerror = () => rej(t.error); }); },
  save() {
    this.ver++;
    const slim = this.slim(); let lsOk = true;
    try { localStorage.setItem(this.key, JSON.stringify(slim)); } catch (e) { lsOk = false; }
    clearTimeout(this._bt); this._bt = setTimeout(() => { this._bt = null; this.saveBig(); }, 1200);
    if (!lsOk && !this._warned) { this._warned = true; toast('Browser storage is nearly full — your data is still being saved (in the browser database), but please download a backup now and then (Settings → Backup).', 7000); }
  },
  async saveBig(slim) {
    if (!this._bigLoaded) return; // don't overwrite the database before it has been read
    try { await this.idbPut([['slim', slim || this.slim()], ...this.BIG.map(k => ['big:' + k, this.data[k]])]); this._bigErr = 0; }
    catch (e) { if (!this._bigErr++) toast('Could not save to the browser database! Download a backup (Settings → Backup).', 6000); }
  },
  // read the big parts (and move them out of localStorage the first time)
  async loadBig() {
    try {
      const r = await this.idbGet(['slim', ...this.BIG.map(k => 'big:' + k)]);
      // the small part: use the database copy if it is newer (localStorage was full)
      const ls = this.data.savedAt || 0;
      if (r.slim && (r.slim.savedAt || 0) > ls + 1000) { const keep = {}; for (const k of this.BIG) keep[k] = this.data[k]; inflateFiles(r.slim.files || []); Object.assign(this.data, r.slim, keep); this.data.settings = { ...DEFAULT_SETTINGS, ...this.data.settings }; }
      for (const k of this.BIG) { const v = r['big:' + k]; if (v !== undefined && v !== null) this.data[k] = v; }
    } catch (e) { }
    this.data.savedGames ||= [];
    this._bigLoaded = true; this.save();
  },
  _t: null,
  saveSoon() { this.ver++; clearTimeout(this._t); this._t = setTimeout(() => this.save(), 600); },
  get S() { return this.data.settings; },
};

// ---------- tree (used by repertoire files and analysis) ----------
function newTree(rootFen = START) { return { nodes: { root: { id: 'root', parent: null, san: null, uci: null, fen: rootFen, children: [], note: '' } } }; }
function addChild(tree, pid, mv) {
  const p = tree.nodes[pid]; const m = tryMove(p.fen, mv); if (!m) return null;
  for (const cid of p.children) if (tree.nodes[cid].uci === m.uci) return cid;
  const id = uid();
  tree.nodes[id] = { id, parent: pid, san: m.san, uci: m.uci, fen: m.fen, children: [], note: '' };
  p.children.push(id); return id;
}
function removeNode(tree, id) {
  if (id === 'root') return 'root';
  const n = tree.nodes[id]; const p = tree.nodes[n.parent];
  p.children = p.children.filter(c => c !== id);
  (function del(x) { for (const c of tree.nodes[x].children) del(c); delete tree.nodes[x]; })(id);
  return p.id;
}
function promote(tree, id) { const n = tree.nodes[id]; if (!n.parent) return; const p = tree.nodes[n.parent]; p.children = [id, ...p.children.filter(c => c !== id)]; }
function pathTo(tree, id) { const out = []; let n = tree.nodes[id]; while (n) { out.unshift(n); n = n.parent ? tree.nodes[n.parent] : null; } return out; }
function mainChild(tree, id) { const c = tree.nodes[id].children[0]; return c || null; }
function mainEnd(tree, id) { let x = id; while (tree.nodes[x].children.length) x = tree.nodes[x].children[0]; return x; }
function moverColor(tree, node) { return node.parent ? stm(tree.nodes[node.parent].fen) : null; }
// transpositions inside one file: a line that ends on a position the file already continues elsewhere
const _twin = new WeakMap();
function twinOf(tree, id) {
  const n = tree.nodes[id]; if (!n || n.children.length || id === 'root') return null;
  let c = _twin.get(tree); const cnt = Object.keys(tree.nodes).length;
  if (!c || c.cnt !== cnt) { const m = new Map(); for (const x of Object.values(tree.nodes)) if (x.children.length) { const k = fenKey(x.fen); if (!m.has(k)) m.set(k, x.id); } c = { cnt, m }; _twin.set(tree, c); }
  const t = c.m.get(fenKey(n.fen)); return t && t !== id ? t : null;
}
// lines for drilling: a line that transposes into another line carries on with that line's moves
function drillLines(tree, from = 'root') {
  const out = [];
  for (const l of allLines(tree, from)) {
    const seen = new Set(l); let ext = [l];
    for (let hop = 0; hop < 3; hop++) {
      const nxt = []; let grew = false;
      for (const a of ext) { const tw = twinOf(tree, a[a.length - 1]); if (!tw || seen.has(tw)) { nxt.push(a); continue; } grew = true; for (const c of allLines(tree, tw)) nxt.push([...a, ...c.slice(1)]); }
      ext = nxt; if (!grew) break;
    }
    out.push(...ext);
  }
  // dedupe: several move orders transposing to the same positions are one drill, not many
  const seenK = new Set();
  return out.filter(l => { const k = l.map(id => fenKey(tree.nodes[id].fen)).join('|'); if (seenK.has(k)) return false; seenK.add(k); return true; });
}
// the node that actually continues a position: a transposed leaf continues through its twin
function effNode(tree, node) { const tw = twinOf(tree, node.id); return tw ? tree.nodes[tw] : node; }
// canonical key for a drill line: the sequence of positions it visits (node ids differ across transpositions)
function lineKey(f, l) { return f.id + '|' + l.map(id => fenKey(f.tree.nodes[id].fen)).join('|'); }
function allLines(tree, from = 'root') {
  const out = [];
  (function walk(id, acc) { const n = tree.nodes[id]; const a = [...acc, id]; if (!n.children.length) out.push(a); else n.children.forEach(c => walk(c, a)); })(from, []);
  return out;
}
function followMoves(tree, text, from = 'root') {
  let id = from;
  const toks = text.replace(/\{[^}]*\}/g, ' ').split(/\s+/).map(w => w.replace(/^\d+\.+/, '')).filter(w => w && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(w));
  for (const w of toks) { const n = tree.nodes[id]; const m = tryMove(n.fen, w); if (!m) return null; const c = n.children.find(c => tree.nodes[c].uci === m.uci); if (!c) return null; id = c; }
  return id;
}
// A file's start point, but never past a position where the file branches (so no line is skipped).
const fileStart = f => {
  if (!f.startId || !f.tree.nodes[f.startId]) return 'root';
  for (const n of pathTo(f.tree, f.startId)) if (n.id !== f.startId && n.children.length > 1) return n.id;
  return f.startId;
};
function startLabel(f) { const p = pathTo(f.tree, fileStart(f)).slice(1); return p.length ? sanLine(f.tree, p) : ''; }
function sanLine(tree, nodes) { return nodes.map((n, i) => { const p = tree.nodes[n.parent]; const s = stm(p.fen), num = fullmove(p.fen); return (s === 'w' ? num + '. ' : (i === 0 ? num + '... ' : '')) + n.san; }).join(' '); }
function countNodes(tree) { return Object.keys(tree.nodes).length - 1; }

// green = learned (3 right in a row) · yellow = last answer right, not 3 in a row yet · red = last answer wrong · grey = never drilled
function moveStatus(n) {
  const r = n.srs; if (!r) return 'grey';
  if (r.last === false || (r.last === undefined && r.box === 0 && r.lapses)) return 'red';
  return (r.streak ?? r.box ?? 0) >= 3 ? 'green' : 'yellow';
}
const ST_RANK = { red: 3, grey: 2, yellow: 1, green: 0 };
function lineStatus(tree, leafId, color) {
  let worst = null;
  for (const n of pathTo(tree, leafId)) if (n.parent && moverColor(tree, n) === color) { const st = moveStatus(n); if (worst == null || ST_RANK[st] > ST_RANK[worst]) worst = st; }
  return worst;
}
function segBar(st, withText = true) {
  const t = st.moves || 1, pc = k => (st[k] / t * 100).toFixed(1);
  return `<div class="seg" title="${st.green} learned · ${st.yellow} in progress · ${st.red} wrong · ${st.grey} not done"><i class="g" style="width:${pc('green')}%"></i><i class="y" style="width:${pc('yellow')}%"></i><i class="r" style="width:${pc('red')}%"></i><i class="n" style="width:${pc('grey')}%"></i></div>` +
    (withText ? `<div class="small muted segt"><span class="dot g"></span>${st.green} learned <span class="dot y"></span>${st.yellow} in progress <span class="dot r"></span>${st.red} wrong <span class="dot n"></span>${st.grey} not done${st.moves && !st.grey && !st.red ? ' — <b style="color:var(--good)">all done ✓</b>' : ''}</div>` : '');
}
function renderTree(tree, curId, el, { onClick, ann = {}, pre = null, mastery = null, rows = false } = {}) {
  el.innerHTML = '';
  el.classList.toggle('rows', !!rows);
  const mk = (node, force, noNum = false) => {
    const p = tree.nodes[node.parent]; const s = stm(p.fen), n = fullmove(p.fen);
    const num = noNum ? '' : (s === 'w' ? n + '. ' : (force ? n + '… ' : ''));
    const a = ann[node.id];
    const sp = document.createElement('span');
    // Chess.com style: only the classes worth flagging get an icon + coloured text, no filled box
    const flag = a && MV_FLAG.has(a.cls);
    sp.className = 'mv' + (node.id === curId ? ' cur' : '') + (flag ? ' ann-' + a.cls : '') + (pre && pre.has(node.id) ? ' pre' : '');
    if (mastery && moverColor(tree, node) === mastery) sp.classList.add({ green: 'ms-known', yellow: 'ms-learn', red: 'ms-weak', grey: 'ms-new' }[moveStatus(node)]);
    sp.dataset.id = node.id;
    sp.textContent = num;
    if (flag) { const ic = document.createElement('span'); ic.className = 'mvic ' + a.cls; ic.textContent = CLS[a.cls].icon; ic.title = CLS[a.cls].label; sp.append(ic); }
    sp.append(node.san);
    if (node.note) { const f = document.createElement('span'); f.className = 'noteflag'; f.textContent = '✎'; f.title = node.note; sp.append(f); }
    if (node.auto?.trap) { const f = document.createElement('span'); f.className = 'noteflag'; f.textContent = '⚠'; f.title = node.auto.trap; sp.append(f); }
    if (!node.children.length && twinOf(tree, node.id)) { const f = document.createElement('span'); f.className = 'noteflag tr'; f.textContent = '↔'; f.title = 'Transposes — this line continues in another line of the file'; sp.append(f); }
    if (mastery && !node.children.length) { const ls = lineStatus(tree, node.id, mastery); if (ls) { const d = document.createElement('span'); d.className = 'ldot ' + ls; d.title = { green: 'Line learned', yellow: 'Line in progress', red: 'Line has a move you got wrong', grey: 'Line not drilled yet' }[ls]; sp.append(d); } }
    return sp;
  };
  function emit(pid, container, force, depth) {
    let p = tree.nodes[pid];
    while (p.children.length) {
      const kids = p.children.map(i => tree.nodes[i]);
      container.append(mk(kids[0], force)); container.append(' ');
      force = false;
      for (const v of kids.slice(1)) {
        const vs = document.createElement('span'); vs.className = 'var' + (depth === 0 ? ' blk' : '');
        vs.append('( '); vs.append(mk(v, true)); vs.append(' ');
        emit(v.id, vs, false, depth + 1);
        vs.append(') '); container.append(vs); force = true;
      }
      p = kids[0];
    }
  }
  // rows of 2 (Chess.com-style): move number + White + Black per row for
  // the main line; variations as blocks below the row they branch from
  function emitRows(pid, container) {
    const chain = []; let p = tree.nodes[pid];
    while (p.children.length) { const k = p.children[0]; chain.push(tree.nodes[k]); p = tree.nodes[k]; }
    const varSpan = v => { const vs = document.createElement('span'); vs.className = 'var blk'; vs.append('( '); vs.append(mk(v, true)); vs.append(' '); emit(v.id, vs, false, 1); vs.append(') '); return vs; };
    let i = 0;
    while (i < chain.length) {
      const node = chain[i];
      const nEl = document.createElement('span'); nEl.className = 'n'; nEl.textContent = fullmove(tree.nodes[node.parent].fen) + '.';
      container.append(nEl);
      container.append(mk(node, false, true));
      i++;
      let black = null;
      if (i < chain.length && moverColor(tree, chain[i]) === 'b' && moverColor(tree, node) === 'w') { black = chain[i]; container.append(mk(black, false, true)); i++; }
      else { const em = document.createElement('span'); em.className = 'mv empty'; container.append(em); }
      for (const nd of [node, black]) {
        if (!nd) continue;
        for (const c of tree.nodes[nd.parent].children.slice(1)) container.append(varSpan(tree.nodes[c]));
      }
    }
  }
  if (rows) emitRows('root', el); else emit('root', el, true, 0);
  if (!tree.nodes.root.children.length) el.innerHTML = '<span class="muted small">No moves yet — make moves on the board.</span>';
  el.onclick = e => { const m = e.target.closest('.mv'); if (m && onClick) onClick(m.dataset.id); };
  const cur = $('.mv.cur', el); if (cur) { const top = cur.offsetTop - el.offsetTop; if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - 30) el.scrollTop = top - 60; }
}

// PGN with variations + comments -> tree (adds into existing tree at rootId)
function importPgnIntoTree(tree, pgn, rootId = 'root', withComments = true) {
  let text = pgn.replace(/\r/g, '');
  // drop headers
  text = text.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ');
  const toks = []; let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '{') { const j = text.indexOf('}', i); toks.push({ t: 'c', v: text.slice(i + 1, j < 0 ? text.length : j) }); i = j < 0 ? text.length : j + 1; continue; }
    if (c === ';') { const j = text.indexOf('\n', i); i = j < 0 ? text.length : j; continue; }
    if (c === '(' || c === ')') { toks.push({ t: c }); i++; continue; }
    let j = i; while (j < text.length && !/[\s(){};]/.test(text[j])) j++;
    toks.push({ t: 'w', v: text.slice(i, j) }); i = j;
  }
  let added = 0, errors = 0;
  // stack of {cur, prev}
  let cur = rootId, prev = null; const stack = [];
  for (const tk of toks) {
    if (tk.t === 'c') {
      const note = tk.v.replace(/\[%[^\]]*\]/g, '').trim();
      if (withComments && note && cur) { const n = tree.nodes[cur]; n.note = n.note ? (n.note.includes(note) ? n.note : n.note + '\n' + note) : note; }
      continue;
    }
    if (tk.t === '(') { stack.push({ cur, prev }); cur = prev; continue; }
    if (tk.t === ')') { const s = stack.pop(); if (s) { cur = s.cur; prev = s.prev; } continue; }
    let w = tk.v;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)) continue;
    if (/^\$\d+$/.test(w)) continue;
    w = w.replace(/^\d+\.+/, ''); if (!w) continue;
    w = w.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
    if (!cur) { errors++; continue; }
    const before = Object.keys(tree.nodes).length;
    const id = addChild(tree, cur, w);
    if (!id) { errors++; cur = null; continue; }
    if (Object.keys(tree.nodes).length > before) added++;
    prev = cur; cur = id;
  }
  return { added, errors };
}
function treeToPgn(tree, headers = {}) {
  const out = [];
  for (const [k, v] of Object.entries(headers)) out.push(`[${k} "${String(v).replace(/"/g, "'")}"]`);
  if (tree.nodes.root.fen !== START) { out.push(`[SetUp "1"]`, `[FEN "${tree.nodes.root.fen}"]`); }
  if (out.length) out.push('');
  const parts = [];
  const cm = n => n.note ? ` {${n.note.replace(/[{}]/g, '')}}` : '';
  const mv = (node, force) => { const p = tree.nodes[node.parent]; const s = stm(p.fen), n = fullmove(p.fen); return (s === 'w' ? n + '. ' : (force ? n + '... ' : '')) + node.san + cm(node); };
  function emit(pid, force) {
    let s = ''; let p = tree.nodes[pid];
    while (p.children.length) {
      const kids = p.children.map(i => tree.nodes[i]);
      s += mv(kids[0], force) + ' '; force = !!kids[0].note;
      for (const v of kids.slice(1)) { s += '(' + mv(v, true) + ' ' + emit(v.id, !!v.note).trim() + ') '; force = true; }
      p = kids[0];
    }
    return s;
  }
  const rootNote = tree.nodes.root.note ? `{${tree.nodes.root.note.replace(/[{}]/g, '')}} ` : '';
  parts.push(rootNote + emit('root', true).trim() + ' *');
  return out.join('\n') + '\n' + parts.join('');
}

// ---------- Stockfish ----------
// Stockfish 18 (lite, NNUE, single-threaded WASM). The wasm bytes are embedded in the worker script itself.
// Offline build: engine is inside this file. Web build: engine is downloaded from unpkg when needed.
const SF_CDN = 'https://unpkg.com/stockfish@18.0.7/bin/stockfish-18-lite-single';
let _sfUrl = null;
function sfUrl() {
  return _sfUrl ||= (async () => {
    const pre = 'self.__wasm=(function(){var s=atob("', post = '");var u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u.buffer})();\n';
    const wEl = document.getElementById('sf-wasm'); let wasmB64, js;
    if (wEl && wEl.textContent.trim().length > 1000) { wasmB64 = wEl.textContent.trim(); js = atob(document.getElementById('sf-js').textContent.trim()); }
    else {
      const [jr, wr] = await Promise.all([fetch(SF_CDN + '.js'), fetch(SF_CDN + '.wasm')]);
      if (!jr.ok || !wr.ok) throw new Error('engine download failed');
      js = (await jr.text()).replace('listener:function(e){postMessage(e)}}', 'listener:function(e){postMessage(e)},wasmBinary:self.__wasm}');
      const u8 = new Uint8Array(await wr.arrayBuffer()); let bin = '';
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      wasmB64 = btoa(bin);
    }
    return URL.createObjectURL(new Blob([pre, wasmB64, post, js], { type: 'text/javascript' }));
  })().catch(e => { toast('Could not load Stockfish — check your internet connection and reload.', 6000); _sfUrl = null; throw e; });
}
const DEPTHS = { fast: 16, normal: 20, deep: 24, max: 28 };
const evalDepth = () => DEPTHS[Store.S.depth] || 20;
function parseInfo(line) {
  const t = line.split(' '); const r = { multipv: 1 };
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === 'depth') r.depth = +t[++i];
    else if (k === 'multipv') r.multipv = +t[++i];
    else if (k === 'score') { const ty = t[++i], v = +t[++i]; if (ty === 'cp') r.cp = v; else r.mate = v; if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') r.bound = true; }
    else if (k === 'pv') { r.pv = t.slice(i + 1); break; }
  }
  return r;
}
class Engine {
  constructor() {
    this.busy = false; this.jobId = 0; this.cur = null; this.idleR = [];
    this.ready = sfUrl().then(url => new Promise(r => {
      this._uciok = r; this.w = new Worker(url);
      this.w.onmessage = e => this._line(String(e.data));
      this.w.postMessage('uci');
    }));
  }
  _line(line) {
    if (line === 'uciok') { this._uciok(); return; }
    const job = this.cur; if (!job) return;
    if (line.startsWith('info') && line.includes(' pv ')) {
      const r = parseInfo(line); if (r.bound || !r.pv) return;
      job.lines[r.multipv - 1] = r;
      if (job.onInfo) { const now = performance.now(); if (now - job.lastT > 120) { job.lastT = now; job.onInfo(job.snap()); } }
    } else if (line.startsWith('bestmove')) {
      const best = line.split(' ')[1];
      this.cur = null; this.busy = false;
      const res = { best: best && best !== '(none)' ? best : null, lines: job.snap(), fen: job.fen };
      if (job.onInfo) job.onInfo(res.lines, true);
      job.resolve(res);
      const rs = this.idleR; this.idleR = []; rs.forEach(f => f());
    }
  }
  waitIdle() { return this.busy ? new Promise(r => this.idleR.push(r)) : Promise.resolve(); }
  async analyze(fen, o = {}) {
    const id = ++this.jobId;
    await this.ready;
    if (this.busy) { this.w.postMessage('stop'); await this.waitIdle(); }
    if (id !== this.jobId || this.busy) return null;
    return this._start(fen, o);
  }
  stop() { this.jobId++; if (this.busy && this.w) this.w.postMessage('stop'); }
  // serial queue: runs jobs one after another, never interrupts (used for evaluations)
  queue(fen, o = {}) {
    const run = async () => { await this.ready; await this.waitIdle(); this.jobId++; return this._start(fen, o); };
    const p = (this._q || Promise.resolve()).then(run); this._q = p.catch(() => { }); return p;
  }
  _start(fen, o) {
    this.busy = true; const side = stm(fen);
    return new Promise(resolve => {
      const job = { lines: [], resolve, onInfo: o.onInfo, fen, lastT: 0 };
      job.snap = () => job.lines.filter(Boolean).map(l => ({ depth: l.depth, pv: l.pv, cp: l.cp == null ? null : (side === 'w' ? l.cp : -l.cp), mate: l.mate == null ? null : (side === 'w' ? l.mate : -l.mate) }));
      this.cur = job;
      this.w.postMessage('setoption name MultiPV value ' + (o.multipv || 1));
      this.w.postMessage('setoption name Skill Level value ' + (o.skill ?? 20));
      this.w.postMessage('setoption name UCI_LimitStrength value ' + (o.elo ? 'true' : 'false'));
      if (o.elo) this.w.postMessage('setoption name UCI_Elo value ' + Math.max(1320, Math.min(3190, o.elo)));
      this.w.postMessage('position fen ' + fen);
      let go = 'go'; if (o.depth) go += ' depth ' + o.depth; if (o.movetime) go += ' movetime ' + o.movetime; if (!o.depth && !o.movetime) go += ' infinite';
      this.w.postMessage(go);
    });
  }
}
const ENG = { _live: null, _eval: null, _play: null,
  get live() { return this._live ||= new Engine(); }, get eval() { return this._eval ||= new Engine(); }, get play() { return this._play ||= new Engine(); } };
function engines() { }
// Review pool (Dec 22): several engines check different positions of a game at the same time — Game Review and the
// Insights background review take about a third of the time. Up to 4 engines on a computer (1 core kept free), 2 on phones.
const REV_POOL_N = (() => { const c = navigator.hardwareConcurrency || 2; const phone = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || ''); return Math.max(1, Math.min(phone ? 2 : 4, c - 1)); })();
const RevPool = {
  list: [],
  get engines() { while (this.list.length < REV_POOL_N) this.list.push(this.list.length ? new Engine() : ENG.eval); return this.list; },
  // evaluate every position (MultiPV 2: the best and second-best lines are all the move labels need);
  // onDone(count) after each one; stop() → resolves early with what is done (missing entries left out)
  async evalAll(fens, o, onDone = () => { }, stop = () => false) {
    const out = new Array(fens.length); let next = 0, done = 0;
    const order = fens.map((f, i) => i).filter(i => { const t = terminalEval(fens[i]); if (t) { out[i] = { best: null, line: t, lines: [t] }; done++; return false; } return true; });
    onDone(done);
    // Dec 26: an engine that stops answering (30 s on one position) is restarted; that position is left out
    const worker = async (E, slot) => {
      while (next < order.length && !stop()) {
        const i = order[next++];
        const r = await Promise.race([E.queue(fens[i], o), sleep(30000).then(() => 'T')]);
        if (r === 'T') { try { E.w?.postMessage('stop'); } catch (e) { } if (E !== ENG.eval) { try { E.w?.terminate(); } catch (e) { } E = this.list[slot] = new Engine(); } continue; }
        if (!r) continue;
        out[i] = { best: r.best, line: r.lines[0], lines: r.lines }; onDone(++done);
      }
    };
    await Promise.all(this.engines.map((E, k) => worker(E, k)));
    return out;
  },
};

const scoreCp = l => l == null ? 0 : (l.mate != null ? (l.mate > 0 ? 10000 - l.mate * 10 : (l.mate < 0 ? -10000 - l.mate * 10 : 0)) : l.cp);
const fmtScore = l => { if (!l) return '…'; if (l.mate != null) return (l.mate > 0 ? '#' : '#-') + Math.abs(l.mate); const v = l.cp / 100; return (v > 0 ? '+' : '') + v.toFixed(2); };
const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-2000, Math.min(2000, cp)))) - 1);
function terminalEval(fen) { const s = gameStatus(fen); if (!s.over) return null; if (s.winner) return { cp: null, mate: 0, pv: [], forced: s.winner === 'w' ? 10000 : -10000 }; return { cp: 0, mate: null, pv: [] }; }
const evalCp = l => l?.forced ?? scoreCp(l);
// ---- saved Game Reviews (compact, stored on the saved game) ----
// A saved review keeps, per ply: classification, accuracy, best move
// (+SAN), and the before/after eval — NOT the engine lines (no PVs).
// It also keeps the review date + depth and a hash of the PGN, so a
// changed game invalidates it.
function strHash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
function miniLine(l) {
  if (!l) return null;
  if (l.forced != null) return { forced: l.forced };
  if (l.mate != null) return { mate: l.mate };
  return { cp: l.cp ?? 0 };
}
function packReview(R, pgn) {
  if (!R || !R.ev || R.ev.length < 2) return null;
  const moves = [];
  for (let i = 1; i < R.ev.length; i++) {
    const x = R.info.get(R.nodes[i].id);
    moves.push({ c: x?.cls || 'good', a: x ? Math.round(x.acc) : 100, k: x?.accSkip ? 1 : undefined, b: R.ev[i - 1].best || null, s: x?.bestSan || null, e: [miniLine(R.ev[i - 1].line), miniLine(R.ev[i].line)] });
  }
  return { v: 1, cal: 3, depth: R.depth || 18, date: new Date().toISOString(), h: strHash(pgn || ''), n: R.ev.length - 1, names: R.names, moves };
}
// Move classifications — SINGLE source of truth for icon + colour.
// Chess.com set (unicode glyphs + colours only; no Chess.com image assets).
// Every surface — board badge, move list, summary table, coach card, key
// moments, eval-graph dots — reads icon/colour from CLS, never its own map.
const CLS = {
  brilliant: { sym: '!!', label: 'Brilliant', tag: '!! Brilliant', icon: '!!', color: '#00b2a9' },
  great: { sym: '!', label: 'Great', tag: '! Great', icon: '!', color: '#2f7de1' },
  book: { sym: '📖', label: 'Book', tag: '📖 Book', icon: '📖', color: '#a88865' },
  best: { sym: '★', label: 'Best', tag: '★ Best', icon: '★', color: '#81b64c' },
  excellent: { sym: '👍', label: 'Excellent', tag: '👍 Excellent', icon: '👍', color: '#5cc98a' },
  good: { sym: '✓', label: 'Good', tag: '✓ Good', icon: '✓', color: '#95b776' },
  inaccuracy: { sym: '?!', label: 'Inaccuracy', tag: '?! Inaccuracy', icon: '?!', color: '#f7c631' },
  mistake: { sym: '?', label: 'Mistake', tag: '? Mistake', icon: '?', color: '#ffa459' },
  miss: { sym: '✗', label: 'Miss', tag: '✗ Miss', icon: '✗', color: '#ff7769' },
  blunder: { sym: '??', label: 'Blunder', tag: '?? Blunder', icon: '??', color: '#fa412d' },
};
const clsColor = c => CLS[c]?.color || '#9aa3b5';
// classes the move list flags (icon + coloured move); the rest show plain
// Book: an established opening move = played in at least 60 games of the Lichess database (your
// rating/speed filters) AND by at least 1.5% of players in that position, while it costs almost nothing
// (<=30cp and <3% win chance). Was 25 games / 0.5%, which let rare sidelines count as book. Chess.com
// is stricter still and drops real mainline moves, so this sits in between.
const SITE_OWNER = 'joshyag33'; // creator of the featured files (gets the ★ on them in My repertoire)
const BOOK_MIN_GAMES = 60, BOOK_MIN_SHARE = 0.015;
const MV_FLAG = new Set(['book', 'brilliant', 'great', 'miss', 'mistake', 'blunder']);
const clsIcon = c => CLS[c]?.icon || '';
// Piece values for sacrifice detection (pawn=1, knight/bishop=3, rook=5, queen=9).
const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function materialNet(fen, color) {
  // Net material for `color` (own pieces minus opponent's), in pawn units.
  let own = 0, opp = 0;
  for (const row of fen.split(' ')[0].split('/')) for (const ch of row) {
    if (/[pnbrqk]/.test(ch)) { const v = PIECE_VAL[ch]; if (color === 'b') own += v; else opp += v; }
    else if (/[PNBRQK]/.test(ch)) { const v = PIECE_VAL[ch.toLowerCase()]; if (color === 'w') own += v; else opp += v; }
  }
  return own - opp;
}
function pieceAtFen(fen, sq) {
  const f = sq.charCodeAt(0) - 97, rk = +sq[1];
  const rows = fen.split(' ')[0].split('/');
  const row = rows[8 - rk]; let file = 0;
  for (const ch of row) { if (/\d/.test(ch)) file += +ch; else { if (file === f) return ch.toLowerCase(); file++; } }
  return null;
}
function legalMoveCount(fen) { try { return new Chess(fen).moves().length; } catch (e) { return 0; } }
function isCaptureMove(fen, uci) {
  // Destination occupied, or a pawn moving diagonally to an empty square
  // (en passant).
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  if (pieceAtFen(fen, to)) return true;
  const p = pieceAtFen(fen, from);
  return p === 'p' && from[0] !== to[0];
}
// Follow the engine PV through captures only, until the position is
// quiet (no capture left in the PV, max 6 plies) — but ONLY captures on
// the square the sacrificed piece landed on (targetSq). The exchange
// that decides whether a move is a sacrifice is the one on that square:
// the opponent takes the piece, you take back on the same square, and
// so on. A capture on a different square is a follow-up tactic (e.g.
// after 13.Rxd7 in the Opera Game, Bxe7+ wins the queen) and must not
// be counted in the sacrifice — following every capture in the PV
// measures the whole combination, not the sacrifice.
// One more distinction: the mover winning back a piece worth MORE than
// the one sacrificed is the PAYOFF of the sacrifice, not the exchange
// settling. When the only defense against the attack is for the opponent
// to give up bigger material on that square (e.g. Qxg7 after Bxg7, then
// Rxg7), counting the recapture would erase a real sacrifice — the sac
// worked, which is why the mover ends up ahead. So the loop stops
// before a mover recapture of a more valuable piece. A trade recapture
// (taking back at most what was offered) is still followed, so trade
// offers stay level and are not Brilliant.
// Returns { sacLoss, finalFen }: how much material the mover is down
// after that exchange finishes. A trade offer is level again here; a
// real sacrifice is still down a piece or more. The old code measured
// after ONE ply only, so a trade offer (opponent takes, you recapture
// next move) looked like a sacrifice.
function quiescentSac(fenBefore, fenAfter, pv, color, targetSq) {
  const netBefore = materialNet(fenBefore, color);
  const sacVal = PIECE_VAL[pieceAtFen(fenAfter, targetSq)] || 0;
  let fen = fenAfter, plies = 0;
  for (const u of (pv || []).slice(0, 8)) {
    if (plies >= 6) break;
    if (u.slice(2, 4) !== targetSq) break; // exchange moved elsewhere — stop
    if (!isCaptureMove(fen, u)) break;
    // mover recapturing a more valuable piece: the sacrifice's payoff,
    // not the exchange settling — stop before it erases the sacrifice.
    if (stm(fen) === color && (PIECE_VAL[pieceAtFen(fen, targetSq)] || 0) > sacVal) break;
    const m = tryMove(fen, u);
    if (!m) break;
    fen = m.fen; plies++;
  }
  return { sacLoss: netBefore - materialNet(fen, color), finalFen: fen, plies };
}
// ---- Brilliant: static exchange on the board (does the opponent win material by taking?) ----
// seeGain(fen, sq): what the side to move gains by starting a capture sequence on sq, always taking
// with its least valuable piece and allowed to stop when continuing would lose (standard SEE, legal
// moves only, so pins and checks are respected).
function seeGain(fen, sq, depth = 0) {
  if (depth > 8) return 0;
  let c; try { c = new Chess(fen); } catch (e) { return 0; }
  const caps = c.moves({ verbose: true }).filter(m => m.to === sq && m.captured);
  if (!caps.length) return 0;
  caps.sort((a, b) => (PIECE_VAL[a.piece] || 0) - (PIECE_VAL[b.piece] || 0));
  const m = caps[0]; const val = m.captured === 'k' ? 0 : (PIECE_VAL[m.captured] || 0);
  const nx = tryMove(fen, m.from + m.to + (m.promotion || '')); if (!nx) return 0;
  return Math.max(0, val + (m.promotion ? PIECE_VAL[m.promotion] - 1 : 0) - seeGain(nx.fen, sq, depth + 1));
}
// hangLoss(fen, color): it is the OPPONENT of color to move — the most material the opponent can win
// with one capture (+ the exchange that follows on that square), and which square.
function hangLoss(fen, color) {
  let c; try { c = new Chess(fen); } catch (e) { return { loss: 0 }; }
  let best = { loss: 0, sq: null };
  const seen = new Set();
  for (const m of c.moves({ verbose: true })) {
    if (!m.captured || seen.has(m.to)) continue;
    // try every capturer on this square, the opponent picks the best one
    for (const mm of c.moves({ verbose: true }).filter(x => x.to === m.to && x.captured)) {
      const nx = tryMove(fen, mm.from + mm.to + (mm.promotion || '')); if (!nx) continue;
      const g = (PIECE_VAL[mm.captured] || 0) - seeGain(nx.fen, m.to);
      if (g > best.loss) best = { loss: g, sq: m.to };
    }
    seen.add(m.to);
  }
  return best;
}
// what the opponent (to move) wins by capturing on one given square (best capturer + exchange)
function sqLoss(fen, sq) {
  let c; try { c = new Chess(fen); } catch (e) { return 0; }
  let best = 0;
  for (const mm of c.moves({ verbose: true }).filter(x => x.to === sq && x.captured)) {
    const nx = tryMove(fen, mm.from + mm.to + (mm.promotion || '')); if (!nx) continue;
    best = Math.max(best, (PIECE_VAL[mm.captured] || 0) - seeGain(nx.fen, sq));
  }
  return best;
}
// fen with the other side to move (a "pass") — to ask "what was already hanging before my move?"
function passFen(fen) { const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; return p.join(' '); }
// sacrificeInfo: how much material the move offers. loss = what the opponent can win right after the
// move (best capture + exchange), measured against the material before the move — so a trade comes out
// level, Bxh7+ Kxh7 counts as a bishop-for-pawn, and a piece left hanging elsewhere (ignoring a threat,
// indirect sacrifice) counts too. hang = what the opponent wins on that one square.
function sacrificeInfo(fenBefore, fenAfter, uci, color) {
  const before = materialNet(fenBefore, color), after = materialNet(fenAfter, color);
  const h = hangLoss(fenAfter, color);
  const loss = before - (after - h.loss);
  // preHang: that same piece was ALREADY hanging before the move (the move ignores a threat rather than
  // creating one) — still a sacrifice, but only when it is the engine's very best move.
  let preHang = false;
  if (h.sq && h.sq !== uci.slice(2, 4)) {
    try { if (!new Chess(fenBefore).inCheck()) { const pre = hangLoss(passFen(fenBefore), color); preHang = pre.sq === h.sq && pre.loss >= h.loss; } } catch (e) { }
  }
  return { loss, hang: h.loss, sq: h.sq, preHang };
}
// ---- Brilliant checks added Dec 24 (tuned on 80 club games + the 100-game benchmark, with the owner) ----
// the least material ANY legal move loses here — a piece that is lost whatever you play is not a sacrifice
function forcedLoss(fenBefore, color) {
  let c; try { c = new Chess(fenBefore); } catch (e) { return 0; }
  let best = Infinity;
  for (const m of c.moves({ verbose: true })) { const u = m.from + m.to + (m.promotion || ''); const t = tryMove(fenBefore, u); if (!t) continue; best = Math.min(best, sacrificeInfo(fenBefore, t.fen, u, color).loss); if (best <= 0) return best; }
  return best === Infinity ? 0 : best;
}
// "Counter-capture": if they take the offered piece, can you win at least as much straight back (one capture + exchange)?
function counterRegains(fenAfter, sq) {
  let c; try { c = new Chess(fenAfter); } catch (e) { return false; }
  const caps = c.moves({ verbose: true }).filter(x => x.to === sq && x.captured); if (!caps.length) return false;
  for (const x of caps) {
    const t = tryMove(fenAfter, x.from + x.to + (x.promotion || '')); if (!t) continue; const val = PIECE_VAL[x.captured] || 0; let back = 0;
    for (const y of new Chess(t.fen).moves({ verbose: true }).filter(y => y.captured)) { const t2 = tryMove(t.fen, y.from + y.to + (y.promotion || '')); if (!t2) continue; back = Math.max(back, (y.captured === 'k' ? 0 : PIECE_VAL[y.captured] || 0) - seeGain(t2.fen, y.to)); }
    if (val - back > 0) return false; // some capture really wins material
  }
  return true;
}
// a mate in 1 is threatened (it would be mate if it were your move again)
function threatensMate(fenAfter) {
  try { const pf = passFen(fenAfter); const c = new Chess(pf); if (c.inCheck()) return false; for (const m of c.moves({ verbose: true })) { const t = new Chess(pf); t.move(m); if (t.isCheckmate()) return true; } } catch (e) { } return false;
}
// neither side has enough material left to win (no pawns, rooks or queens; at most one minor piece or two knights)
function deadMaterial(fen) {
  const b = fen.split(' ')[0]; const side = re => (b.match(re) || []).map(ch => ch.toLowerCase());
  const ok = p => !p.some(x => 'prq'.includes(x)) && (p.length <= 1 || p.every(x => x === 'n'));
  return ok(side(/[PNBRQ]/g)) && ok(side(/[pnbrq]/g));
}
// Follow the full PV (any moves, max 8 plies) to its end position.
function pvEndFen(fenAfter, pv) {
  let fen = fenAfter;
  for (const u of (pv || []).slice(0, 8)) { const m = tryMove(fen, u); if (!m) break; fen = m.fen; }
  return fen;
}
// Offered sacrifice: the moved piece is left where the opponent can
// capture it. For each such capture, the mover's best recapture on that
// square; the opponent picks the capture that leaves the mover worst
// off. Returns { loss, drawAfterCapture }: loss is how much material the
// mover is down if the piece is taken (after the best recapture);
// drawAfterCapture is true if taking the piece — or the best recapture
// after it — ends the game in a draw (stalemate / insufficient material).
// This is the draw-sacrifice case: the opponent declines the sac in the
// engine PV (taking it also draws), so the PV never shows a material
// loss, but the piece is genuinely offered.
function offeredSac(fenBefore, fenAfter, movedTo, color) {
  const netBefore = materialNet(fenBefore, color);
  let loss = 0, drawAfterCapture = false;
  try {
    const c = new Chess(fenAfter);
    const caps = c.moves({ verbose: true }).filter(m => m.to === movedTo && m.captured);
    for (const cap of caps) {
      const f1 = tryMove(fenAfter, cap.from + cap.to + (cap.promotion || ''));
      if (!f1) continue;
      const st1 = gameStatus(f1.fen);
      if (st1.over && !st1.winner) drawAfterCapture = true;
      let bestNet = materialNet(f1.fen, color);
      const c2 = new Chess(f1.fen);
      for (const r of c2.moves({ verbose: true }).filter(m => m.to === movedTo && m.captured)) {
        const f2 = tryMove(f1.fen, r.from + r.to + (r.promotion || ''));
        if (!f2) continue;
        const st2 = gameStatus(f2.fen);
        if (st2.over && !st2.winner) drawAfterCapture = true;
        bestNet = Math.max(bestNet, materialNet(f2.fen, color));
      }
      loss = Math.max(loss, netBefore - bestNet);
    }
  } catch (e) { /* not a legal position — no offered sacrifice */ }
  return { loss, drawAfterCapture };
}
// Classify one move from engine evals (centipawns, White's perspective).
// Bands are Chess.com's published Classification V2 expected-points table,
// as win% (expected points = win%/100): Excellent <2, Good <5, Inaccuracy
// <10, Mistake <20, Blunder >=20. Best = engine top move (or a mate at
// least as short as the engine's).
// NO rating adjustment: one unadjusted win% curve (winPct, the Lichess
// logistic) for everyone. Rating varies by time control, PGN headers may
// lack it, and Chess.com's exact rating formula is unpublished — so a
// rating-adjusted score would be unreproducible guesswork in this trainer.
// opts: { brilliant, great, legalCount, mateBest } — Brilliant/Great are
// decided by the caller (needs MultiPV + material), not here.
// Labels use a steeper win% curve, calibrated on Chess.com Game Reviews (4 games: 84% of moves labelled the
// same, vs 73% with the flat curve): stricter in balanced positions, more forgiving once a game is decided.
// Brilliant / Great / Miss and accuracy keep using winPct — the Brilliant results must not change.
const LABEL_K = 0.0085;
// game accuracy = average of the move accuracies, spread out around 85 (×1.2) so clean games score higher and rough
// games lower, softened above 95 — refitted Dec 22 on 132 sides of Chess.com event games (club to GM level) plus
// 14 sides of the owner's own reviews: ≈ +2.6 / +0.8 above Chess.com (was +4.9 / +2.0) — slightly above, never below on average
function accStretch(m) { if (m == null || isNaN(m)) return m; let x = 85 + (m - 85) * 1.2; if (x > 95) x = 95 + (x - 95) * 0.6; return Math.max(0, Math.min(100, x)); }
const LABEL_K_ = LABEL_K;
const winPctL = cp => 50 + 50 * (2 / (1 + Math.exp(-LABEL_K * Math.max(-2000, Math.min(2000, cp)))) - 1);
function classify(beforeCp, afterCp, color, played, best, opts = {}) {
  const s = color === 'w' ? 1 : -1;
  const drop = winPct(s * beforeCp) - winPct(s * afterCp);
  const dropL = winPctL(s * beforeCp) - winPctL(s * afterCp);
  if (opts.legalCount === 1) return { cls: (played === best || opts.mateBest) ? 'best' : 'good', drop }; // forced: only one legal move — don't punish it
  if (opts.brilliant) return { cls: 'brilliant', drop };
  if (opts.great) return { cls: 'great', drop };
  if (played === best || opts.mateBest) return { cls: 'best', drop };
  // Mistake ≥ 12 and Blunder ≥ 30 (were 10 / 20): fitted on Chess.com's labels in 80 event games rated ~1500–2100
  // plus 41 Speed Chess Championship games — the old cut-offs called many Chess.com Mistakes Blunders (31 vs 9).
  const cls = dropL < 2 ? 'excellent' : dropL < 5 ? 'good' : dropL < 12 ? 'inaccuracy' : dropL < 30 ? 'mistake' : 'blunder';
  return { cls, drop };
}
// Rate every move of a reviewed game (pure: nodes = path of tree nodes, ev = engine evals per ply,
// book = Set of node ids that are book moves). Returns { info, ann }. Used by Game Review and the tests.
function classifyGame(nodes, ev, book) {
  const info = new Map(), ann = {};
  let prevCls = null;
  for (let i = 1; i < ev.length; i++) {
    if (!ev[i] || !ev[i - 1]) break;
    const node = nodes[i]; const col = stm(nodes[i - 1].fen); const s = col === 'w' ? 1 : -1;
    const b = evalCp(ev[i - 1].line), a = evalCp(ev[i].line);
    const wb = winPct(s * b), wa = winPct(s * a);
    const cpLoss = s * (b - a); // centipawns this move gave away, from the mover's side
    const legalCount = legalMoveCount(nodes[i - 1].fen);
    // Mate at least as short as the engine's counts as Best even if it
    // isn't the engine's exact top move (several mating moves can exist).
    const afterMate = ev[i].line?.mate != null ? s * ev[i].line.mate : null;
    const bestMate = ev[i - 1].line?.mate != null ? s * ev[i - 1].line.mate : null;
    // With a forced mate on the board, only moves that keep the fastest mate count: checkmate itself, or a
    // mate that got SHORTER (after a correct move the count drops by one — M2 -> M1). M1 -> M2 or M2 -> M2
    // wastes a move: that is Excellent, never Best/Great/Brilliant.
    const deliversMate = ev[i].line?.forced != null && s * ev[i].line.forced > 0;
    const mateBest = deliversMate || (afterMate != null && afterMate > 0 && (bestMate == null || bestMate <= 0 || afterMate < bestMate));
    const hadMate = bestMate != null && bestMate > 0;
    const topOrMate = node.uci === ev[i - 1].best || mateBest; // the only way to be "best" when a mate exists
    // Second-best line (MultiPV 2): how much worse is the next-best move?
    const secondLine = ev[i - 1].lines?.[1];
    const gapCp = secondLine ? s * (evalCp(ev[i - 1].lines[0]) - evalCp(secondLine)) : null;
    // Draw-sacrifice inputs (the ...Rook-perpetual / stalemate path below, unchanged):
    const pvAfter = ev[i].line?.pv || [];
    const offered = offeredSac(nodes[i - 1].fen, nodes[i].fen, node.uci.slice(2, 4), col);
    const pvEndSt = gameStatus(pvEndFen(nodes[i].fen, pvAfter));
    const pvEndDraw = pvEndSt.over && !pvEndSt.winner;
    // Brilliant v3 (tuned on 100 real Chess.com Brilliants — chessigma.com benchmark, 94/100 found):
    // a SOUND PIECE SACRIFICE = after the move the opponent can win material by capturing (static
    // exchange on that square, measured against the material before the move): net >= 2, or net >= 1
    // when the piece taken is worth 2+ more than what takes it (e.g. 23.hxg6 leaving Be3 to ...fxe3).
    // It does not matter whether the engine line takes it — many brilliancies are offers the opponent
    // must decline. Trades come out level and never count. Plus: best or within 6% win chance of best,
    // not bad afterwards (>= 45% win chance), and not already completely winning without it (2nd-best
    // move < 97% win chance) unless the move leads to a forced mate. Not when it is the only legal move.
    const sac = sacrificeInfo(nodes[i - 1].fen, node.fen, node.uci, col);
    const w2nd = secondLine ? winPct(s * evalCp(secondLine)) : null;
    // getting out of check while some OTHER piece stays en prise is a forced reply, not a sacrifice
    let evasion = false; try { evasion = new Chess(nodes[i - 1].fen).inCheck() && sac.sq !== node.uci.slice(2, 4); } catch (e) { }
    // a piece you already left en prise with your PREVIOUS move (and the opponent didn't take) is not a new
    // sacrifice — otherwise every move after an earlier offer would count (e.g. 9.Nb5 a6 10.d5, 11.Bf4, 14.Qxe5)
    // …but only when that first offer was itself a mistake (e.g. 9.Nb5? a6 — then 10.d5, 11.Bf4, 14.Qxe5 aren't Brilliant);
    // if the original offer was a good move, keeping it on offer can still be Brilliant (Chess.com does the same)
    let stale = false;
    if (sac.sq && sac.sq !== node.uci.slice(2, 4) && i >= 2) {
      try {
        let j = i - 2, origin = null;
        for (let k = 0; j >= 1 && k < 10; k++, j -= 2) {
          const inChk = new Chess(nodes[j].fen).inCheck(); // they were in check: they couldn't take it then
          const pieceThere = pieceAtFen(nodes[j].fen, sac.sq) === pieceAtFen(node.fen, sac.sq);
          if (!pieceThere || !(inChk || sqLoss(nodes[j].fen, sac.sq) >= sac.hang)) break;
          if (!inChk) origin = nodes[j];
        }
        const oc = origin && info.get(origin.id)?.cls;
        stale = !!origin && ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(oc);
      } catch (e) { }
    }
    let isSac = legalCount > 1 && !evasion && !stale && (sac.loss >= 2 || (sac.loss >= 1 && sac.hang >= 2));
    const givesCheck = /[+#]/.test(node.san || '');
    if (isSac && !givesCheck && sac.loss >= 2) {
      // Dec 24: a piece that is lost whatever you play isn't a sacrifice — only material given beyond that counts
      // (e.g. 8...Be7 when the f6-knight is already lost). Rook checks in a perpetual are left alone (checks skip this).
      const fl = forcedLoss(nodes[i - 1].fen, col); if (fl >= 2 && sac.loss - fl < 2) isSac = false;
    }
    if (isSac && !givesCheck && !/x/.test(node.san || '') && sac.sq && sac.sq !== node.uci.slice(2, 4) && counterRegains(node.fen, sac.sq) && !threatensMate(node.fen)) {
      // Dec 24 counter-capture: a quiet move that leaves ANOTHER piece hanging, threatens no mate, and wins back at
      // least as much if they take it is a trade, not a sacrifice (e.g. 28.Rc1 Bxa1 29.Rxc2). Real Chess.com Brilliants of
      // this shape almost always offer the piece that moved, capture material, check or threaten mate. 7 false gone, 1 real lost.
      isSac = false;
    }
    if (isSac && sac.sq) {
      // Dec 24: giving material so that nobody can win any more (two knights vs a bare king…) is not Brilliant —
      // the stalemate sacrifice below still is
      try { const x = new Chess(node.fen).moves({ verbose: true }).find(x => x.to === sac.sq && x.captured); if (x && deadMaterial(tryMove(node.fen, x.from + x.to + (x.promotion || '')).fen)) isSac = false; } catch (e) { }
    }
    // Dec 24: in a completely won position, giving up a rook or more still counts even though other moves win too (Chess.com does)
    const wonSac = wb >= 97 && wa >= 97 && sac.loss >= 5;
    // Every sacrifice that qualifies is Brilliant — including each rook check in a perpetual (owner's choice).
    const isBrilliant = isSac &&
      (hadMate ? topOrMate : (topOrMate || wb - wa <= 6)) && wa >= 45 &&
      (w2nd == null || w2nd < 97 || (afterMate != null && afterMate > 0) || wonSac) &&
      // the sacrifice must matter: the next-best move is clearly worse (≥ 2% win chance), or the piece left hanging is
      // worth more than what you lose in the end. Fitted on Chess.com's labels in 80 event games (~1800): false
      // Brilliants 19 → 9 with the same 19 of 22 real ones found; 83 of 100 real Chess.com Brilliants still found.
      (mateBest || w2nd == null || wb - w2nd >= 2 || sac.hang > sac.loss || wonSac);
    // Draw sacrifice (!!): the other Brilliant. You are losing, you
    // offer a piece, and taking it is an immediate draw (stalemate) —
    // so the opponent declines it in the engine PV and the PV shows no
    // material loss at all. It only counts when the move is the engine's
    // best (or near it) AND the only good move (2nd-best >= 150cp
    // worse): that is what stops every check in a perpetual from being
    // Brilliant, and what lets the engine's blindness at the start of
    // the perpetual (it cannot see the draw yet, so the first sacs are
    // not labelled) stand — Chess.com behaves the same way.
    const isDrawBrilliant = !isBrilliant && legalCount > 1 &&
      (node.uci === ev[i - 1].best || cpLoss <= 30) &&
      s * b <= -50 && wa >= 25 && offered.loss >= 3 && (offered.drawAfterCapture || pvEndDraw) &&
      gapCp != null && gapCp >= 150;
    const isBrilliantAll = isBrilliant || isDrawBrilliant;
    // Great (!): best/near-best and the only good move (2nd-best >=150cp
    // worse), or a move that flips the game (losing to equal, equal to
    // winning). Brilliant takes priority — a move is never both.
    // The only-good-move branch also needs wa >= 40: a forced recapture
    // in a position that is already lost (accuracy ~30) is the best move
    // there, but it is not a Great move.
    const isGreat = !isBrilliant && (hadMate ? topOrMate : (node.uci === ev[i - 1].best || cpLoss <= 25)) && ((gapCp != null && gapCp >= 150 && Math.abs(s * b) <= 600 && wa >= 40) || (wb < 50 && wa >= 60) || (wb < 40 && wa >= 50));
    let { cls } = classify(b, a, col, node.uci, ev[i - 1].best, { legalCount, brilliant: isBrilliantAll, great: isGreat, mateBest });
    // Walking into a forced mate you weren't already facing is never just an Inaccuracy, even when you were
    // already losing (win chance only falls from ~8% to 0%): Mistake, or Blunder if you still had a game (>= 20%).
    const allowsMate = afterMate != null && afterMate < 0 || (ev[i].line?.forced != null && s * ev[i].line.forced < 0);
    const wasMated = bestMate != null && bestMate < 0;
    if (allowsMate && !wasMated && wb >= 5 && legalCount > 1 && ['best', 'excellent', 'good', 'inaccuracy', 'mistake'].includes(cls)) cls = wb >= 20 ? 'blunder' : 'mistake';
    // Book (Dec 22: up to 50cp / 5% instead of 30cp / 3%, Inaccuracies included — theory moves wobble that much at review
    // depth); a Brilliant book move stays Brilliant, a real Mistake in a book line is still a Mistake
    if (book.has(node.id) && cpLoss <= 50 && wb - wa < 5 && !['mistake', 'blunder', 'brilliant', 'miss'].includes(cls)) cls = 'book';
    // the first 10 moves, level position (within ±1.5): losing a little (≤ 40cp) is Good, not an Inaccuracy
    else if (cls === 'inaccuracy' && i <= 20 && Math.abs(b) <= 150 && cpLoss <= 40) cls = 'good';
    // Miss (fitted on Chess.com's own labels, 41 Speed Chess Championship games): the opponent's last move was an
    // error (Mistake/Blunder/Miss) and instead of punishing it you gave the chance back — that is a Miss, whatever
    // its size, unless your move lets yourself be mated (that stays a Blunder). Chess.com agreement on
    // Mistake/Miss/Blunder: 50 → 73 of 166.
    // Dec 22: only when you give back a real amount (≥ 10% on the label curve) — a small slip after their error stays an
    // Inaccuracy (80 club games: 22 false Misses gone, 5 real ones lost)
    else if (['inaccuracy', 'mistake', 'blunder'].includes(cls) && ['mistake', 'blunder', 'miss'].includes(prevCls) && !(allowsMate && !wasMated) && winPctL(s * b) - winPctL(s * a) >= 10) cls = 'miss';
    // per-move accuracy from the win% lost (Lichess curve made stricter to sit closer to Chess.com: 0.04354 -> 0.052, no +1 bonus)
    // accuracy (calibrated on Chess.com reviews): per-move curve 0.08; a harmless move in an already-decided position
    // (either side ≥ 90% win chance, losing < 5) doesn't count toward the game's accuracy (accSkip)
    const acc = cls === 'book' ? 100 : Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.08 * Math.max(0, wb - wa)) - 3.1669));
    const accSkip = cls !== 'book' && (wb >= 90 || wb <= 10) && wb - wa < 5;
    const bestSan = ev[i - 1].best ? tryMove(nodes[i - 1].fen, ev[i - 1].best)?.san : null;
    // f: the inputs behind the label (used to calibrate against Chess.com; not shown anywhere)
    let pvMat = null; try { pvMat = materialNet(pvEndFen(nodes[i].fen, pvAfter), col) - materialNet(nodes[i - 1].fen, col); } catch (e) { }
    const w2 = secondLine ? winPct(s * evalCp(secondLine)) : null; const w3 = ev[i - 1].lines?.[2] ? winPct(s * evalCp(ev[i - 1].lines[2])) : null;
    const f = { wb, wa, w2, w3, gapCp, top: node.uci === ev[i - 1].best, mateBest, hadMate, legal: legalCount, sacLoss: sac.loss, sacHang: sac.hang, stale, evasion, isSac, pvMat, prevCls, capture: /x/.test(node.san || '') };
    info.set(node.id, { cls, col, acc, accSkip, f, before: ev[i - 1].line, after: ev[i].line, best: ev[i - 1].best, bestSan, fenB: nodes[i - 1].fen, ply: i });
    // Move list shows the icon for EVERY class now (was: bad moves only,
    // and Miss showed '?' instead of '✗'). renderTree reads CLS via ann.
    ann[node.id] = { cls, sym: CLS[cls]?.sym || '' };
    prevCls = cls;
  }
  return { info, ann };
}
function setEvalBar(el, line, orientation = 'w') {
  if (!el) return;
  const cp = line ? evalCp(line) : 0;
  const p = Math.max(2, Math.min(98, winPct(cp)));
  const fill = el.firstElementChild, lab = el.lastElementChild;
  el.classList.toggle('flip', orientation === 'b');
  fill.style.height = p + '%';
  let txt = '';
  if (line) { if (line.forced != null) txt = line.forced > 0 ? '1-0' : '0-1'; else if (line.mate != null) txt = 'M' + Math.abs(line.mate); else txt = (Math.abs(cp) / 100).toFixed(1); }
  lab.textContent = txt;
  const whiteAhead = cp >= 0;
  // number sits at the end of the bar belonging to the side that is ahead (like chess.com)
  const whiteEnd = orientation === 'w' ? 'bottom' : 'top';
  const end = whiteAhead ? whiteEnd : (whiteEnd === 'bottom' ? 'top' : 'bottom');
  lab.style.top = lab.style.bottom = ''; lab.style[end] = '4px';
  lab.className = whiteAhead ? 'wl' : 'bl';
}

// ---------- sounds (synthesised, no files needed) ----------
const Sound = {
  ctx: null,
  on() { return Store.S.sound !== false; },
  // Safari only lets audio start inside a tap/click/key press and can leave it 'suspended' or
  // 'interrupted' (after switching tabs) — so unlock it on the first gesture and resume whenever needed.
  c() { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state !== 'running') { try { this.ctx.resume(); } catch (e) { } } return this.ctx; },
  unlock() {
    try {
      const c = this.c(); const src = c.createBufferSource(); src.buffer = c.createBuffer(1, 1, 22050); src.connect(c.destination); src.start(0);
    } catch (e) { }
  },
  tone(f, d, type = 'sine', v = .12, at = 0, to) {
    const c = this.c(), t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + .03);
  },
  knock(d, v, freq) {
    const c = this.c(), t = c.currentTime, n = Math.floor(c.sampleRate * d), buf = c.createBuffer(1, n, c.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4);
    const src = c.createBufferSource(); src.buffer = buf; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 1.2;
    const g = c.createGain(); g.gain.value = v; src.connect(bp).connect(g).connect(c.destination); src.start(t);
  },
  move() { this.knock(.06, 1.4, 1700); this.tone(190, .07, 'triangle', .10); },
  capture() { this.knock(.09, 1.8, 1100); this.tone(130, .1, 'triangle', .16); this.knock(.05, .8, 2600); },
  check() { this.move(); this.tone(880, .1, 'square', .035, .05); this.tone(1175, .12, 'square', .03, .13); },
  castle() { this.move(); setTimeout(() => this.move(), 110); },
  ok() { this.tone(660, .09, 'sine', .11); this.tone(990, .16, 'sine', .11, .08); },
  bad() { this.tone(240, .22, 'sawtooth', .05, 0, 150); },
  end() { this.tone(523, .14, 'sine', .1); this.tone(659, .14, 'sine', .1, .12); this.tone(784, .28, 'sine', .1, .24); },
  // Brilliant!! — a quick rising sparkle arpeggio over a soft bell chord
  brilliant() {
    [784, 988, 1175, 1568, 1976].forEach((f, k) => this.tone(f, .22, 'sine', .09, k * .055));
    [2637, 3136, 3951].forEach((f, k) => this.tone(f, .12, 'triangle', .035, .28 + k * .05));
    [523, 659, 784].forEach(f => this.tone(f, .9, 'sine', .045, .3));
  },
  play(k) { if (!this.on()) return; try { this[k](); } catch (e) { } },
  forMove(prevFen, fen, last) {
    const cnt = f => f.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
    const st = gameStatus(fen);
    if (st.over) return this.play('end');
    if (st.check) return this.play('check');
    if (cnt(fen) < cnt(prevFen)) return this.play('capture');
    const p = prevFen.split(' ')[0]; const king = last && /[Kk]/.test((new Board.Probe(p)).at(last.from) || '');
    if (king && Math.abs(last.from.charCodeAt(0) - last.to.charCodeAt(0)) === 2) return this.play('castle');
    this.play('move');
  },
};

// ---------- Board ----------
class Board {
  constructor(el, { onMove, movable, premoveColor, onPremove } = {}) {
    this.el = el; el.classList.add('board'); this.onMove = onMove; this.movable = movable || (() => true);
    this.premoveColor = premoveColor || (() => null); this.onPremove = onPremove;
    this.orientation = 'w'; this.fen = START; this.last = null; this.sel = null; this.dests = []; this.arrows = []; this.base = []; this.user = []; this.userMarks = []; this._dragArrow = null; this.marks = []; this.premove = null; this.preSel = false;
    this.sqEls = [];
    for (let i = 0; i < 64; i++) { const d = document.createElement('div'); d.className = 'sq'; el.append(d); this.sqEls.push(d); }
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('viewBox', '0 0 8 8'); this.svg.classList.add('arrows'); el.append(this.svg);
    this.promoEl = document.createElement('div'); this.promoEl.className = 'promo'; el.append(this.promoEl);
    el.addEventListener('pointerdown', e => this._down(e));
    setTimeout(() => attachKb(this, document.getElementById(el.id.replace(/-board$/, '-kb'))), 0);
    el.addEventListener('contextmenu', e => e.preventDefault());
    this.render();
  }
  sqName(i) { const r = Math.floor(i / 8), c = i % 8; return this.orientation === 'w' ? 'abcdefgh'[c] + (8 - r) : 'abcdefgh'[7 - c] + (r + 1); }
  sqIndex(sq) { const f = sq.charCodeAt(0) - 97, rk = +sq[1]; return this.orientation === 'w' ? (8 - rk) * 8 + f : (rk - 1) * 8 + (7 - f); }
  pieces() {
    const map = {}; const rows = this.fen.split(' ')[0].split('/');
    rows.forEach((row, ri) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { map['abcdefgh'[f] + (8 - ri)] = { t: ch.toLowerCase(), c: ch === ch.toUpperCase() ? 'w' : 'b' }; f++; } } });
    return map;
  }
  set(fen, last = null, keepArrows = false, silent = false) {
    const prev = this.fen;
    if (!silent && last && prev !== fen && this.el.offsetParent !== null) Sound.forMove(prev, fen, last);
    this.fen = fen; this.last = last; this.sel = null; this.dests = []; this.preSel = false; this.marks = []; this.badge = null; if (!keepArrows) { this.arrows = []; this.base = []; this.user = []; this.userMarks = []; this._dragArrow = null; } this.render();
  }
  setOrientation(c) { if (this.orientation !== c) { this.orientation = c; this.render(); } }
  flip() { this.orientation = this.orientation === 'w' ? 'b' : 'w'; this.render(); }
  setArrows(a) { this.arrows = a || []; this.drawArrows(); }
  // repertoire arrows: a separate layer the engine arrow never overwrites
  setBase(a) { this.base = a || []; this.drawArrows(); }
  // user-drawn arrows (Chess.com-style): their own layer, cleared on the next move / board set
  setUserArrows(a) { this.user = a || []; this.drawArrows(); }
  clearUser() { this.user = []; this.userMarks = []; this._dragArrow = null; this.render(); }
  setMarks(m) { this.marks = m || []; this.render(); }
  setBadge(b) { this.badge = b || null; this.render(); }
  // Brilliant!! effect: the piece spins with a teal glow and a burst of sparkles
  celebrate(sq) {
    const el = this.sqEls[this.sqIndex(sq)]; if (!el) return;
    const pc = $('.pc', el); if (pc) { pc.classList.remove('brill-spin'); void pc.offsetWidth; pc.classList.add('brill-spin'); setTimeout(() => pc.classList.remove('brill-spin'), 1300); }
    const burst = document.createElement('div'); burst.className = 'brill-burst';
    for (let k = 0; k < 12; k++) { const d = document.createElement('i'); d.style.setProperty('--a', (k * 30) + 'deg'); d.style.setProperty('--d', (38 + (k % 3) * 14) + 'px'); burst.append(d); }
    el.append(burst); setTimeout(() => burst.remove(), 1200);
  }
  render() {
    const pm = this.pieces(); let chk = null;
    const st = gameStatus(this.fen);
    if (st.check || (st.over && st.winner)) { const side = stm(this.fen); for (const [sq, p] of Object.entries(pm)) if (p.t === 'k' && p.c === side) chk = sq; }
    this.sqEls.forEach((d, i) => {
      const sq = this.sqName(i); const r = Math.floor(i / 8), c = i % 8;
      const f = sq.charCodeAt(0) - 97, rk = +sq[1];
      d.className = 'sq ' + ((f + rk) % 2 ? 'd' : 'l');
      if (this.last && (sq === this.last.from || sq === this.last.to)) d.classList.add('last');
      if (sq === this.sel) d.classList.add('selx');
      if (sq === chk) d.classList.add('chk');
      if (this.dests.includes(sq)) { d.classList.add('dest'); if (pm[sq]) d.classList.add('cap'); }
      if (this.premove && (sq === this.premove.from || sq === this.premove.to)) d.classList.add('pre');
      if (this.marks.includes(sq)) d.classList.add('mark');
      if (this.userMarks.includes(sq)) d.classList.add('umark');
      const bdg = this.badge && this.badge.sq === sq ? `<span class="bdg ${this.badge.cls}">${clsIcon(this.badge.cls)}</span>` : '';
      let html = '';
      if (c === 0) html += `<span class="coord r">${rk}</span>`;
      if (r === 7) html += `<span class="coord f">${'abcdefgh'[f]}</span>`;
      const p = pm[sq]; if (p) html += `<span class="pc ${p.c}">${GLYPH[p.t]}︎</span>`;
      html += bdg;
      d.innerHTML = html; d.dataset.sq = sq;
    });
    this.drawArrows();
  }
  drawArrows() {
    const ctr = sq => { const i = this.sqIndex(sq); return [i % 8 + .5, Math.floor(i / 8) + .5]; };
    let s = '<defs>'; const cols = { g: '#15a046', b: '#2f7de1', r: '#d33', y: '#e0a800', o: '#f08c00' };
    for (const [k, v] of Object.entries(cols)) s += `<marker id="ah-${k}-${this.el.id}" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="${v}"/></marker>`;
    s += '</defs>';
    const same = (a, b) => a.from === b.from && a.to === b.to;
    const list = [...this.base, ...this.arrows.filter(a => !(a.color === 'g' && this.base.some(b => same(a, b)))), ...this.user, ...(this._dragArrow ? [this._dragArrow] : [])];
    for (const a of list) {
      const [x1, y1] = ctr(a.from), [x2, y2] = ctr(a.to); const k = a.color || 'g';
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy); if (!L) continue;
      const st = `stroke="${cols[k]}" stroke-width="${a.w || .17}" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="${a.op || .8}" marker-end="url(#ah-${k}-${this.el.id})"`;
      if ((Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1)) {
        // knight move: L-shaped arrow — two squares along the long side, then one across (like Chess.com)
        const [cx, cy] = Math.abs(dy) === 2 ? [x1, y2] : [x2, y1];
        const ldx = x2 - cx, ldy = y2 - cy, ll = Math.hypot(ldx, ldy);
        s += `<path d="M${x1},${y1} L${cx},${cy} L${x2 - ldx / ll * .35},${y2 - ldy / ll * .35}" ${st}/>`;
      } else {
        const ex = x2 - dx / L * .35, ey = y2 - dy / L * .35;
        s += `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" ${st}/>`;
      }
    }
    this.svg.innerHTML = s;
  }
  _sqAt(x, y) {
    const r = this.el.getBoundingClientRect(); const c = Math.floor((x - r.left) / (r.width / 8)), rw = Math.floor((y - r.top) / (r.height / 8));
    if (c < 0 || c > 7 || rw < 0 || rw > 7) return null; return this.sqName(rw * 8 + c);
  }
  _rightDown(e) {
    // Chess.com-style: right-click drag draws an arrow, right-click a square highlights it.
    // (On a Mac trackpad, two-finger click / Ctrl-click also arrives as button 2.)
    // Your arrows are always red, so they never look like the engine's green or the repertoire's blue.
    // Drawing the same arrow
    // again removes it. Arrows clear on the next move / board set (see set()).
    this.sel = null; this.dests = []; if (this.premove) { this.premove = null; this.onPremove && this.onPremove(null); } this.render();
    const from = this._sqAt(e.clientX, e.clientY); if (!from) return;
    const color = 'r'; // your own arrows are always red (engine = green, repertoire = blue)
    let to = from;
    const move = ev => { const sq = this._sqAt(ev.clientX, ev.clientY); if (sq && sq !== to) { to = sq; this._dragArrow = { from, to, color }; this.drawArrows(); } };
    const up = ev => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel);
      this._dragArrow = null;
      const end = this._sqAt(ev.clientX, ev.clientY);
      if (end && end !== from) {
        const a = { from, to: end, color };
        const i = this.user.findIndex(x => x.from === a.from && x.to === a.to && x.color === a.color);
        if (i >= 0) this.user.splice(i, 1); else this.user.push(a);
      } else {
        const i = this.userMarks.indexOf(from);
        if (i >= 0) this.userMarks.splice(i, 1); else this.userMarks.push(from);
      }
      this.render();
    };
    const cancel = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); this._dragArrow = null; this.drawArrows(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
  }
  _legal(from) { try { return new Chess(this.fen).moves({ square: from, verbose: true }).map(m => m.to); } catch (e) { return []; } }
  // squares a piece could go to on your next turn (used for premoves while the opponent is thinking)
  _preDests(from, color) {
    try { const f = this.fen.split(' '); f[1] = color; f[3] = '-'; return new Chess(f.join(' ')).moves({ square: from, verbose: true }).map(m => m.to); } catch (e) { return []; }
  }
  _down(e) {
    e.preventDefault(); // stops Safari from selecting/dragging the piece as text
    if (e.button === 2 || (e.ctrlKey && e.button === 0)) { this._rightDown(e); return; }
    // a normal (left / one-finger) click anywhere on the board wipes your drawn arrows and highlights, like Chess.com
    if ((this.user && this.user.length) || (this.userMarks && this.userMarks.length)) { this.user = []; this.userMarks = []; this._dragArrow = null; this.drawArrows(); this.render(); }
    if (this.promoEl.classList.contains('on')) return;
    const sq = this._sqAt(e.clientX, e.clientY); if (!sq) return;
    if (this.sel && this.dests.includes(sq)) { this._try(this.sel, sq); return; }
    const p = this.pieces()[sq];
    const preCol = this.premoveColor();
    const normal = p && p.c === stm(this.fen) && this.movable();
    const pre = !normal && preCol && p && p.c === preCol && stm(this.fen) !== preCol;
    if (!normal && !pre) { this.sel = null; this.dests = []; if (this.premove && preCol) { this.premove = null; this.onPremove && this.onPremove(null); } this.render(); return; }
    const wasSel = this.sel === sq;
    this.preSel = !!pre;
    this.sel = sq; this.dests = pre ? this._preDests(sq, preCol) : this._legal(sq); this.render();
    // drag
    const sqEl = this.sqEls[this.sqIndex(sq)]; const pc = $('.pc', sqEl); if (!pc) return;
    const ghost = pc.cloneNode(true); ghost.classList.add('ghost'); document.body.append(ghost);
    ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; pc.classList.add('drag');
    const move = ev => { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; };
    const up = ev => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel);
      ghost.remove(); pc.classList.remove('drag');
      const to = this._sqAt(ev.clientX, ev.clientY);
      if (to && to !== sq && this.dests.includes(to)) this._try(sq, to);
      else if (to === sq && wasSel) { this.sel = null; this.dests = []; this.render(); }
    };
    const cancel = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); ghost.remove(); pc.classList.remove('drag'); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
  }
  _try(from, to) {
    const p = this.pieces()[from];
    if (this.preSel) {
      const promo = p && p.t === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : '';
      this.sel = null; this.dests = []; this.preSel = false; this.premove = { from, to }; this.render();
      this.onPremove && this.onPremove(from + to + promo); return;
    }
    const finish = promo => { this.sel = null; this.dests = []; this.onMove && this.onMove(from + to + (promo || '')); };
    if (p && p.t === 'p' && (to[1] === '8' || to[1] === '1')) {
      this.promoEl.innerHTML = ''; this.promoEl.classList.add('on');
      for (const t of ['q', 'r', 'b', 'n']) { const b = document.createElement('button'); b.textContent = GLYPH[t] + '︎'; b.onclick = ev => { ev.stopPropagation(); this.promoEl.classList.remove('on'); finish(t); }; this.promoEl.append(b); }
      return;
    }
    finish('');
  }
}
Board.Probe = class { constructor(placement) { this.m = {}; placement.split('/').forEach((row, ri) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { this.m['abcdefgh'[f] + (8 - ri)] = ch; f++; } } }); } at(sq) { return this.m[sq]; } };
// type a move on the keyboard (e.g. Nf3, e4, O-O, or e2e4)
function attachKb(board, input) {
  if (!input) return;
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; e.preventDefault();
    const raw = input.value.trim(); if (!raw) return;
    if (!board.movable()) { toast('Not your move right now'); return; }
    const tries = [raw, raw.replace(/^([nbrqk])/, c => c.toUpperCase()), raw.replace(/0/g, 'O'), raw.toLowerCase()];
    let m = null; for (const t of tries) { m = tryMove(board.fen, t); if (m) break; }
    if (!m) { input.classList.add('bad'); setTimeout(() => input.classList.remove('bad'), 500); toast('"' + raw + '" isn\'t a legal move here'); return; }
    input.value = ''; board.onMove && board.onMove(m.uci);
  });
}
// captured pieces, like Chess.com: each side's row shows what it has taken, and +N for whoever is ahead in material (Dec 24)
function renderCaps(id, fen, orientation = 'w') {
  const T = $('#' + id + '-capT'), B = $('#' + id + '-capB'); if (!T || !B) return;
  const b = fen.split(' ')[0], cnt = ch => (b.match(new RegExp(ch, 'g')) || []).length, full = { p: 8, n: 2, b: 2, r: 2, q: 1 }, V = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const G = { w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕' }, b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' } };
  let mw = 0, mb = 0; for (const k of 'pnbrq') { mw += cnt(k.toUpperCase()) * V[k]; mb += cnt(k) * V[k]; }
  const row = side => { const opp = side === 'w' ? 'b' : 'w'; let h = ''; for (const k of 'pnbrq') { const have = cnt(opp === 'w' ? k.toUpperCase() : k); const lost = Math.max(0, full[k] - have); h += G[opp][k].repeat(lost); } const d = side === 'w' ? mw - mb : mb - mw; return `<span class="capp">${h}</span>${d > 0 ? `<b class="capd">+${d}</b>` : ''}`; };
  const top = orientation === 'w' ? 'b' : 'w'; T.innerHTML = row(top); B.innerHTML = row(top === 'w' ? 'b' : 'w');
}
function boardBlock(id, { evalbar = true, caps = false } = {}) {
  return `<div class="boardcol">${caps ? `<div class="capbar" id="${id}-capT"></div>` : ''}<div class="bwrap">${evalbar ? `<div class="evalbar" id="${id}-eval"><div></div><span></span></div>` : ''}<div id="${id}-board"></div></div>${caps ? `<div class="capbar" id="${id}-capB"></div>` : ''}
  <div class="navbar" id="${id}-nav"></div><div class="kbrow"><input type="text" id="${id}-kb" class="kbmove" placeholder="⌨ type a move, e.g. Nf3 — Enter" autocomplete="off" spellcheck="false"></div></div>`;
}

// ---------- ONE global game filter ----------
// Time period + time control, shared by every view that shows your imported
// Chess.com games (My Games, Home, explorer, Drill's left-prep). View-only:
// all games stay imported; All time / All time controls = today's behavior.
// tc / per: My Games' filter by default; the explorer and the Drill pass their own (Dec 24)
function filteredGames(withBanned, tc = Store.S.myTc, per = Store.S.myPeriod) {
  tc = tc || 'all'; per = per || 'all'; const cut = per === 'all' ? 0 : Date.now() - (+per) * 30.44 * 864e5;
  return Store.data.games.filter(g => (tc === 'all' || g.tc === tc) && g.end >= cut && (withBanned || !isBanned(g)));
}
const TC_OPTS = '<option value="all">All time controls</option><option value="bullet">Bullet</option><option value="blitz">Blitz</option><option value="rapid">Rapid</option><option value="daily">Daily</option><option value="classical">Classical</option>', PER_OPTS = '<option value="all">All time</option><option value="1">Last month</option><option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option><option value="24">Last 2 years</option>';

// ---------- explorer over your own Chess.com games ----------
const MyEx = {
  key: '', map: null, n: 0, building: null,
  fkey() { const S = Store.S; return [S.exTc, S.exPer, S.myColor, Store.gamesVer, Store.data.games.length].join('|'); },
  games() {
    const S = Store.S;
    return filteredGames(false, S.exTc, S.exPer).filter(g => (S.myColor === 'both' || g.my === S.myColor));
  },
  async ensure(onProg) {
    const k = this.fkey(); if (k === this.key && this.map) return;
    if (this.building && this.building.k === k) return this.building.p;
    const p = (async () => {
      const games = this.games(); const map = await indexGames(games, onProg);
      this.map = map; this.n = games.length; this.key = k; this.building = null;
    })();
    this.building = { k, p }; return p;
  },
  query(fen) { return queryIndex(this.map, fen); },
};
// Each Chess.com game's first 50 moves, read once per session and reused everywhere.
const GameMoves = {
  map: new Map(), warming: null,
  parse(g) {
    const body = g.pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\$\d+/g, ' ');
    const toks = body.split(/\s+/).map(t => t.replace(/^\d+\.+/, '')).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).slice(0, 50);
    let start = START; const fm = g.pgn.match(/\[FEN "([^"]+)"\]/); if (fm) start = fm[1];
    const c = new Chess(start); const fens = [c.fen()], sans = [], ucis = [];
    for (const t of toks) { let m; try { m = c.move(t); } catch (e) { break; } if (!m) break; sans.push(m.san); ucis.push(m.from + m.to + (m.promotion || '')); fens.push(c.fen()); }
    return { fens, sans, ucis };
  },
  get(g) { let r = this.map.get(g.id); if (!r) { try { r = this.parse(g); } catch (e) { r = { fens: [START], sans: [], ucis: [], bad: true }; } this.map.set(g.id, r); } return r; },
  ready() { return Store.data.games.every(g => this.map.has(g.id)); },
  // read all games in small batches so the page never freezes
  warm(onProg) {
    if (this.warming) return this.warming;
    const p = (async () => {
      const G = Store.data.games; let t = performance.now();
      for (let i = 0; i < G.length; i++) {
        if (!this.map.has(G[i].id)) this.get(G[i]);
        if (performance.now() - t > 12) { onProg && onProg(i, G.length); await sleep(0); t = performance.now(); }
      }
    })();
    // clear the flag only after the promise exists (with nothing to do the loop finishes at once, and the old
    // in-body reset ran before the assignment — leaving a finished promise stuck as "busy" forever)
    this.warming = p; p.finally(() => { if (this.warming === p) this.warming = null; });
    return p;
  },
};
async function indexGames(games, onProg) {
      const map = new Map();
      for (let i = 0; i < games.length; i++) {
        const g = games[i];
        if (i % 150 === 0) { onProg && onProg(i, games.length); await sleep(0); }
        const wr = g.res === 'D' ? 'd' : ((g.res === 'W') === (g.my === 'w') ? 'w' : 'b');
        const gm = GameMoves.get(g);
        for (let k = 0; k < gm.sans.length; k++) {
          const key = fenKey(gm.fens[k]);
          let rec = map.get(key); if (!rec) map.set(key, rec = new Map());
          let e = rec.get(gm.sans[k]); if (!e) rec.set(gm.sans[k], e = { san: gm.sans[k], uci: gm.ucis[k], white: 0, draws: 0, black: 0, last: 0, lastId: null });
          if (wr === 'w') e.white++; else if (wr === 'd') e.draws++; else e.black++;
          if (g.end > e.last) { e.last = g.end; e.lastId = g.id; }
        }
      }
      return map;
}
function queryIndex(map, fen) {
    const rec = map?.get(fenKey(fen)); const moves = rec ? [...rec.values()].sort((a, b) => (b.white + b.draws + b.black) - (a.white + a.draws + a.black)) : [];
    const sum = k => moves.reduce((a, m) => a + m[k], 0);
    return { white: sum('white'), draws: sum('draws'), black: sum('black'), moves, mine: true };
}

// ---------- Lichess explorer ----------
const exCache = new Map();
async function explorerFetch(fen, db) {
  const S = Store.S;
  if (db === 'mine') { await MyEx.ensure(); return MyEx.query(fen); }
  const f = encodeURIComponent(fen);
  const url = db === 'masters' ? `https://explorer.lichess.ovh/masters?fen=${f}&moves=15&topGames=0`
    : `https://explorer.lichess.ovh/lichess?variant=standard&fen=${f}&speeds=${S.speeds.join(',')}&ratings=${S.ratings.join(',')}&moves=15&topGames=0&recentGames=0`;
  if (exCache.has(url)) return exCache.get(url);
  const headers = {}; if (S.lichessToken) headers.Authorization = 'Bearer ' + S.lichessToken.trim();
  const r = await fetch(url, { headers });
  if (r.status === 401 || r.status === 403) throw new Error('AUTH');
  if (r.status === 429) throw new Error('RATE');
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json(); exCache.set(url, j); return j;
}
class ExplorerPanel {
  constructor(el, { onPick }) { this.el = el; this.onPick = onPick; this.req = 0; this.fen = null; }
  // ✓ (green) = a move your files have here — yours, or the opponent reply your files are ready for
  mark(san, inr) { return inr ? '✓ ' : ''; }
  tip(san, inr) {
    const nm = inr ? this.info?.mine?.get(san) : this.info?.prep?.get(san);
    if (inr) return nm ? 'Your move in: ' + nm.join(', ') : 'Already in your file';
    return nm ? 'Opponent reply you have prepared in: ' + nm.join(', ') : 'Click to play';
  }
  async show(fen, inRep = new Set(), info = null) {
    this.fen = fen; this.inRep = inRep; this.info = info;
    const S = Store.S; const id = ++this.req;
    const head = `<h3>Opening explorer <span class="sp"></span>
      <select class="exdb small"><option value="lichess" ${S.explorerDb === 'lichess' ? 'selected' : ''}>Lichess players</option><option value="masters" ${S.explorerDb === 'masters' ? 'selected' : ''}>Masters</option><option value="mine" ${S.explorerDb === 'mine' ? 'selected' : ''}>My Chess.com games</option></select></h3>
      <div class="row small exmine" style="margin:-2px 0 8px;display:none">
        <select class="small ex-tc">${TC_OPTS}</select><select class="small ex-per">${PER_OPTS}</select>
        <select class="small ex-col"><option value="both">As White & Black</option><option value="w">As White</option><option value="b">As Black</option></select>
      </div>`;
    if (!this.el.innerHTML) this.el.innerHTML = head + '<div class="exbody"></div>';
    else { const sel = $('.exdb', this.el); if (sel) sel.value = S.explorerDb; }
    $('.exdb', this.el).onchange = e => { S.explorerDb = e.target.value; Store.save(); this.show(this.fen, this.inRep, this.info); };
    const mineRow = $('.exmine', this.el); mineRow.style.display = S.explorerDb === 'mine' ? '' : 'none';
    $('.ex-col', this.el).value = S.myColor;
    $('.ex-col', this.el).onchange = e => { S.myColor = e.target.value; Store.save(); this.show(this.fen, this.inRep, this.info); };
    // the explorer's own time control + period (Dec 24)
    $('.ex-tc', this.el).value = S.exTc || 'all'; $('.ex-per', this.el).value = S.exPer || 'all';
    $('.ex-tc', this.el).onchange = $('.ex-per', this.el).onchange = () => { S.exTc = $('.ex-tc', this.el).value; S.exPer = $('.ex-per', this.el).value; Store.save(); this.show(this.fen, this.inRep, this.info); };
    const body = $('.exbody', this.el);
    if (S.explorerDb === 'mine') {
      if (!Store.data.games.length) { body.innerHTML = `<div class="small muted">No Chess.com games loaded yet. <a href="#" class="go-games">Load them in My Games</a> (choose "All time" to get your whole history).</div>`; $('.go-games', body).onclick = e => { e.preventDefault(); switchView('games'); }; return; }
      if (MyEx.fkey() !== MyEx.key) body.innerHTML = '<div class="small muted"><span class="spin"></span> Indexing your games…</div>';
      await MyEx.ensure((i, n) => { if (id === this.req) body.innerHTML = `<div class="small muted"><span class="spin"></span> Indexing your games… ${i}/${n}</div>`; });
      if (id !== this.req) return;
      const j = MyEx.query(fen); const tot = j.white + j.draws + j.black;
      const oldest = Store.data.games.reduce((a, g) => Math.min(a, g.end || Infinity), Infinity);
      let h = `<div class="small" style="margin-bottom:6px"><b>${tot}</b> of your ${MyEx.n} matching games reached this position <span class="muted">· games loaded back to ${isFinite(oldest) ? new Date(oldest).toLocaleDateString() : '?'}</span></div>`;
      if (!j.moves.length) h += '<div class="muted small">None of your games reached this position with these filters.</div>';
      else {
        h += '<table><tr><th>Move</th><th>Played</th><th>Games</th><th>White / Draw / Black</th><th>Last played</th></tr>';
        for (const m of j.moves) {
          const n = m.white + m.draws + m.black; const pw = Math.round(m.white / n * 100), pd = Math.round(m.draws / n * 100), pb = 100 - pw - pd; const inr = inRep.has(m.san);
          h += `<tr class="click ${inr ? 'inrep' : ''}" data-san="${esc(m.san)}" title="${esc(this.tip(m.san, inr))}"><td>${this.mark(m.san, inr)}${esc(m.san)}</td><td>${Math.round(n / tot * 100)}%</td><td>${n}</td>
            <td><div class="wdb"><div class="w" style="width:${pw}%">${pw > 14 ? pw + '%' : ''}</div><div class="d" style="width:${pd}%">${pd > 14 ? pd + '%' : ''}</div><div class="b" style="width:${pb}%">${pb > 14 ? pb + '%' : ''}</div></div></td><td class="small muted exdate" title="${m.last ? esc(new Date(m.last).toLocaleDateString()) : ''}">${m.last ? shortDate(m.last) : ''}</td></tr>`;
        }
        h += '</table>';
      }
      body.innerHTML = h; $$('tr.click', body).forEach(tr => tr.onclick = () => this.onPick(tr.dataset.san)); return;
    }
    if (!S.lichessToken) {
      body.innerHTML = `<div class="small muted">Lichess requires a free personal API token for the opening explorer. <a href="#" class="go-set">Add it in Settings</a> (takes 30 seconds).</div>`;
      $('.go-set', body).onclick = e => { e.preventDefault(); openSettings(); }; return;
    }
    body.innerHTML = '<div class="small muted"><span class="spin"></span> Loading…</div>';
    await sleep(250); if (id !== this.req) return;
    try {
      const j = await explorerFetch(fen, S.explorerDb); if (id !== this.req) return;
      const tot = j.white + j.draws + j.black;
      let h = `<div class="small" style="margin-bottom:6px">${j.opening ? `<b>${esc(j.opening.eco)} · ${esc(j.opening.name)}</b> · ` : ''}<span class="muted">${tot.toLocaleString()} games</span></div>`;
      if (!j.moves.length) h += '<div class="muted small">No games in this database from this position.</div>';
      else {
        h += '<table><tr><th>Move</th><th>Played</th><th>Games</th><th>White / Draw / Black</th></tr>';
        for (const m of j.moves) {
          const n = m.white + m.draws + m.black; const pw = Math.round(m.white / n * 100), pd = Math.round(m.draws / n * 100), pb = 100 - pw - pd;
          const inr = inRep.has(m.san);
          h += `<tr class="click ${inr ? 'inrep' : ''}" data-san="${esc(m.san)}" title="${esc(this.tip(m.san, inr))}"><td>${this.mark(m.san, inr)}${esc(m.san)}</td><td>${tot ? Math.round(n / tot * 100) : 0}%</td><td>${n.toLocaleString()}</td>
            <td><div class="wdb"><div class="w" style="width:${pw}%">${pw > 12 ? pw + '%' : ''}</div><div class="d" style="width:${pd}%">${pd > 12 ? pd + '%' : ''}</div><div class="b" style="width:${pb}%">${pb > 12 ? pb + '%' : ''}</div></div></td></tr>`;
        }
        h += '</table>';
      }
      body.innerHTML = h;
      $$('tr.click', body).forEach(tr => tr.onclick = () => this.onPick(tr.dataset.san));
    } catch (e) {
      if (id !== this.req) return;
      const msg = e.message === 'AUTH' ? 'Lichess rejected the token. Check it in Settings.' : e.message === 'RATE' ? 'Lichess rate limit hit — wait a minute.' :
        'Could not reach the Lichess explorer (offline, or blocked by the browser). ';
      body.innerHTML = `<div class="small muted">${msg} <a href="https://lichess.org/analysis/standard/${encodeURIComponent(fen.replace(/ /g, '_'))}#explorer" target="_blank" rel="noopener">Open this position on Lichess ↗</a></div>`;
    }
  }
}

// ---------- engine panel (live analysis) ----------
class EnginePanel {
  constructor(el, { onPick, evalEl, board }) {
    this.el = el; this.onPick = onPick; this.evalEl = evalEl; this.board = board; this.on = Store.S.showEngine; this.fen = null;
    el.innerHTML = `<h3>Stockfish <span class="sp"></span><span class="small muted dep"></span><button class="small tog"></button></h3><div class="elines small"></div>`;
    $('.tog', el).onclick = () => { this.on = !this.on; Store.S.showEngine = this.on; Store.save(); this.on ? this.show(this.fen) : this.stop(); this._tog(); };
    this._tog();
  }
  _tog() { $('.tog', this.el).textContent = this.on ? 'Turn off' : 'Turn on'; if (!this.on) { $('.elines', this.el).innerHTML = '<span class="muted">Engine off.</span>'; $('.dep', this.el).textContent = ''; this.evalEl?.classList.add('hide'); this.board?.setArrows([]); } else this.evalEl?.classList.remove('hide'); }
  stop() { ENG._live?.stop(); }
  show(fen) {
    this.fen = fen; if (!this.on || !fen) return;
    engines();
    const term = terminalEval(fen);
    if (term) { $('.elines', this.el).innerHTML = `<span class="muted">${gameStatus(fen).text}</span>`; setEvalBar(this.evalEl, term, this.board?.orientation); this.board?.setArrows([]); return; }
    $('.elines', this.el).innerHTML = '<span class="muted"><span class="spin"></span> thinking…</span>';
    ENG.live.analyze(fen, {
      multipv: 3, depth: Store.S.liveDepth || 22, onInfo: (lines) => {
        if (this.fen !== fen || !this.on) return;
        $('.dep', this.el).textContent = 'depth ' + (lines[0]?.depth || 0);
        $('.elines', this.el).innerHTML = lines.map((l, i) => `<div class="eline" data-i="${i}"><span class="sc">${fmtScore(l)}</span><span class="pv">${esc(pvToSan(fen, l.pv, 10))}</span></div>`).join('');
        $$('.eline', this.el).forEach(d => d.onclick = () => { const l = lines[+d.dataset.i]; if (l?.pv[0]) this.onPick(l.pv[0]); });
        setEvalBar(this.evalEl, lines[0], this.board?.orientation);
        if (this.board && lines[0]?.pv?.[0] && !(this.noArrow && this.noArrow())) { const u = lines[0].pv[0]; this.board.setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'g', op: .55 }]); }
      }
    });
  }
}

// ---------- repertoire index ----------
let _sig = { ver: -1, sig: '' };
function repSig() { if (_sig.ver !== Store.ver) _sig = { ver: Store.ver, sig: Store.data.files.map(f => f.id + f.color + Object.keys(f.tree.nodes).length).join('|') }; return _sig.sig; }
let _idx = { ver: -1, map: null };
function repIndex() {
  const sig = repSig(); if (_idx.sig === sig && _idx.map) return _idx.map;
  const map = new Map();
  for (const f of Store.data.files) for (const n of Object.values(f.tree.nodes)) {
    const k = fenKey(n.fen); if (!map.has(k)) map.set(k, []); map.get(k).push({ file: f, node: n });
  }
  _idx = { sig, map }; return map;
}
// moves your files contain at this position (for files of `color`)
function repMovesAt(fen, color) {
  const hits = (repIndex().get(fenKey(fen)) || []).filter(h => !color || h.file.color === color);
  const sans = new Map();
  for (const h of hits) for (const c of h.node.children) { const n = h.file.tree.nodes[c]; if (!sans.has(n.san)) sans.set(n.san, { san: n.san, uci: n.uci, file: h.file, node: n }); }
  return { inBook: hits.length > 0, moves: [...sans.values()], hits };
}

// ===================================================================
// VIEW: Repertoire
// ===================================================================
const Rep = {
  fileId: null, nodeId: 'root',
  file() { return Store.data.files.find(f => f.id === this.fileId) || null; },
  init() {
    const v = $('#v-rep');
    v.innerHTML = boardBlock('rep') + `<div class="side" id="rep-side">
      <div class="card" id="rep-files"><h3>Opening files <span class="sp"></span><button class="small" id="rep-aib">🤖 Build with AI</button><button class="small primary" id="rep-new">+ New file</button></h3><div class="flist" id="rep-flist"></div></div>
      <div id="rep-body"></div></div>`;
    this.board = new Board($('#rep-board'), { onMove: u => this.play(u), movable: () => !!this.file() });
    $('#rep-nav').innerHTML = `<button data-a="start" title="Start">⏮</button><button data-a="back" title="Back (←)">◀</button><button data-a="fwd" title="Forward (→)">▶</button><button data-a="end" title="End of main line">⏭</button><button data-a="flip" title="Flip board">⇅</button>`;
    $('#rep-nav').onclick = e => { const a = e.target.closest('button')?.dataset.a; if (a) this.nav(a); };
    $('#rep-new').onclick = () => this.newFile();
    $('#rep-aib').onclick = () => Builder.open();
    if (Store.data.files.length) this.fileId = Store.data.files[0].id;
    this.renderAll();
  },
  nav(a) {
    const f = this.file(); if (a === 'flip') { this.board.flip(); this.refreshBoard(); return; } if (!f) return;
    const t = f.tree;
    if (a === 'start') this.nodeId = this.nodeId === fileStart(f) ? 'root' : fileStart(f);
    if (a === 'back' && t.nodes[this.nodeId].parent) this.nodeId = t.nodes[this.nodeId].parent;
    if (a === 'fwd') { const c = mainChild(t, this.nodeId); if (c) this.nodeId = c; }
    if (a === 'end') this.nodeId = mainEnd(t, this.nodeId);
    this.refresh();
  },
  play(uci) {
    const f = this.file(); if (!f) return;
    const tw = twinOf(f.tree, this.nodeId); const join = tw && f.tree.nodes[tw].children.find(c => f.tree.nodes[c].uci === uci);
    if (join) { this.nodeId = join; this.refresh(); toast('↔ Transposition — joined your existing line'); return; }
    const id = addChild(f.tree, this.nodeId, uci); if (!id) return;
    this.nodeId = id; Store.saveSoon(); this.refresh(); this.renderFiles();
  },
  playSan(san) { const f = this.file(); if (!f) return; const id = addChild(f.tree, this.nodeId, san); if (id) { this.nodeId = id; Store.save(); this.refresh(); } },
  renderFiles() {
    const el = $('#rep-flist'); const files = Store.data.files;
    if (!files.length) { el.innerHTML = '<div class="muted small">No files yet.</div>'; return; }
    el.innerHTML = files.map(f => {
      const st = drillStats(f);
      return `<div class="fitem ${f.id === this.fileId ? 'on' : ''}" data-id="${f.id}"><span class="pill ${f.color}">${f.color === 'w' ? 'White' : 'Black'}</span><span class="nm">${esc(f.name)}</span><span class="small muted">${st.lines} lines</span><span style="width:120px">${segBar(st, false)}</span></div>`;
    }).join('');
    $$('.fitem', el).forEach(d => d.onclick = () => { this.fileId = d.dataset.id; this.nodeId = fileStart(this.file()); this.renderAll(); });
  },
  renderAll() {
    this.renderFiles();
    const f = this.file(); const body = $('#rep-body');
    $$('#rep-side > [data-rb]').forEach(x => x.remove()); // cards from the last render (moved out of #rep-body so they can be reordered)
    if (!f) {
      body.innerHTML = `<div class="card empty"><div class="big">♞</div><h2 style="margin:6px 0">Build your opening repertoire</h2>
        <p class="muted">Create a file for each opening (e.g. "Italian Game — White" or "Caro-Kann — Black").<br>Play moves on the board to add lines, branch into variations, and write what to do in each position.<br>Then drill them, play them out against Stockfish, and check your Chess.com games against them.</p>
        <div class="row" style="justify-content:center"><button class="primary" id="rep-ai">🤖 Build one with AI</button><button id="rep-new2">+ Create your first file</button><button id="rep-sample">Load an example file</button><button id="rep-lib">📚 Browse the Library</button></div></div>`;
      $('#rep-lib').onclick = () => switchView('lib');
      $('#rep-new2').onclick = () => this.newFile(); $('#rep-sample').onclick = () => this.loadSample(); $('#rep-ai').onclick = () => Builder.open();
      this.board.set(START); $('#rep-eval').classList.add('hide'); return;
    }
    body.innerHTML = `
      <div class="card" id="rep-filecard"><h3><span class="pill ${f.color}">${f.color === 'w' ? 'White' : 'Black'}</span> <span style="color:var(--text);text-transform:none;letter-spacing:0;font-size:15px">${esc(f.name)}</span><span class="sp"></span>
        <button class="small" id="rep-edit">Edit</button><button class="small" id="rep-imp">Import PGN</button><button class="small" id="rep-exp">Export</button></h3>
        ${f.desc ? `<div class="small muted" style="margin:-2px 0 6px;white-space:pre-wrap">${esc(f.desc)}</div>` : ''}
        <div class="small" style="margin-bottom:6px">📍 File starts ${startLabel(f) ? `after <b>${esc(startLabel(f))}</b>` : 'from the initial position'} <button class="small" id="rep-setstart" style="margin-left:6px">Start file at current move</button></div>
        <div class="row small" style="margin:-2px 0 4px;gap:10px"><label><input type="checkbox" id="rep-ms" ${Store.S.mastery !== false ? 'checked' : ''}> Mastery colors</label>${Store.S.mastery !== false ? '<span class="msleg"><span class="dot g"></span>learned (3 right in a row) <span class="dot y"></span>right, not 3 yet <span class="dot r"></span>wrong last time <span class="dot n"></span>not done</span>' : ''}</div>
        <div class="tree" id="rep-tree"></div>
        <div class="row" style="margin-top:8px">
          <button class="small" id="rep-main">↑ Make main line</button><button class="small danger" id="rep-del">✕ Delete move & after</button>
          <span class="sp" style="flex:1"></span>
          <button class="small" id="rep-coach">🧠 Coach: find gaps</button><button class="small" id="rep-auto">🏷 Auto-notes</button><button class="small" id="rep-drill">🎯 Drill</button><button class="small" id="rep-playai">⚔ Play from here</button><button class="small" id="rep-ana">🔍 Analyze</button>
        </div>
        <div id="rep-auto-v"></div>
        <div class="small muted" id="rep-hint" style="margin-top:8px"></div><div class="small" id="rep-trans" style="margin-top:4px"></div>
</div>
      <div class="card" id="rep-notes"><h3 style="text-transform:none;letter-spacing:0;font-size:14px;color:var(--text);display:flex;align-items:center"><span id="rep-note-h">Notes</span><span class="sp"></span><button class="small" id="rep-addnote" title="Write your own note on this move">✎ Add note</button></h3><textarea id="rep-note" rows="4" style="display:none" placeholder="What's the idea here? Plans, traps, typical mistakes, what to do if they deviate…"></textarea></div>
      <div class="card" id="rep-coachbox" style="display:none"></div>
      <div class="card" id="rep-eng"></div>
      <div class="card" id="rep-ex"></div>`;
    $('#rep-setstart').onclick = () => { f.startId = this.nodeId === 'root' ? null : this.nodeId; Store.save(); const want = this.nodeId, got = fileStart(f); toast(got !== want && want !== 'root' ? 'The file branches before that move, so it starts at the branch point instead (' + (startLabel(f) || 'move 1') + ') — otherwise those lines would be skipped.' : (f.startId ? 'File now starts after ' + startLabel(f) + '. Drills begin here; earlier moves are played automatically.' : 'File starts from the initial position'), 5000); this.renderAll(); };
    $('#rep-coach').onclick = () => Coach.run(f);
    $('#rep-auto').onclick = () => AutoNotes.run(f);
    $('#rep-edit').onclick = () => this.editFile();
    $('#rep-ms').onchange = e => { Store.S.mastery = e.target.checked; Store.save(); this.renderAll(); };
    $('#rep-imp').onclick = () => this.importPgn();
    $('#rep-exp').onclick = () => this.exportFile();
    $('#rep-main').onclick = () => { if (this.nodeId !== 'root') { promote(f.tree, this.nodeId); Store.save(); this.refresh(); } };
    $('#rep-del').onclick = async () => {
      if (this.nodeId === 'root') return;
      const n = f.tree.nodes[this.nodeId]; const cnt = allLines(f.tree, this.nodeId).length;
      const ok = await modal('Delete move?', `<p>Delete <b>${esc(n.san)}</b> and everything after it (${cnt} line${cnt > 1 ? 's' : ''})?</p>`, [{ label: 'Cancel', value: 0 }, { label: 'Delete', cls: 'primary', value: 1 }]);
      if (ok) { this.nodeId = removeNode(f.tree, this.nodeId); Store.save(); this.refresh(); this.renderFiles(); }
    };
    $('#rep-drill').onclick = () => { Drill.selectFile(f.id); switchView('drill'); };
    $('#rep-playai').onclick = () => { Play.setupFrom(pathTo(f.tree, this.nodeId), f.color); switchView('play'); };
    $('#rep-ana').onclick = () => { Ana.loadPath(pathTo(f.tree, this.nodeId)); switchView('ana'); };
    $('#rep-addnote').onclick = () => { this._noteOpen = this.nodeId; $('#rep-note').style.display = ''; $('#rep-addnote').style.display = 'none'; $('#rep-note').focus(); };
    if ($('#rep-note')) $('#rep-note').oninput = e => { f.tree.nodes[this.nodeId].note = e.target.value; Store.saveSoon(); this._treeOnly(); };
    this.engine = new EnginePanel($('#rep-eng'), { onPick: u => this.play(u), evalEl: $('#rep-eval'), board: this.board });
    this.engine.noArrow = () => true; // the board shows your file's moves instead of the engine's
    this.explorer = new ExplorerPanel($('#rep-ex'), { onPick: s => this.playSan(s) });
    // right column: every card collapsible (▾) and movable (▲), remembered — same as Analyze
    const side = $('#rep-side'); for (const c of [...body.children]) { c.dataset.rb = '1'; side.append(c); }
    side._ordered = false; panelize(side, 'rep'); if (!side._watched) { side._watched = true; watchHeight(side); }
    this.board.setOrientation(f.color);
    this.refresh();
  },
  _treeOnly() { const f = this.file(); const pre = new Set(pathTo(f.tree, fileStart(f)).slice(1).map(n => n.id)); if (pre.size) pre.delete(fileStart(f)); renderTree(f.tree, this.nodeId, $('#rep-tree'), { onClick: id => { this.nodeId = id; this.refresh(); }, pre, mastery: Store.S.mastery !== false ? f.color : null }); },
  refreshBoard() { const f = this.file(); if (!f) return; const n = f.tree.nodes[this.nodeId]; this.board.set(n.fen, n.uci ? { from: n.uci.slice(0, 2), to: n.uci.slice(2, 4) } : null);
    // arrows for the moves in this file: main move blue, alternatives yellow
    const tw = twinOf(f.tree, this.nodeId); // a transposed position shows the moves of the line it joins
    this.board.setBase((tw ? f.tree.nodes[tw] : n).children.map((c, i) => { const k = f.tree.nodes[c]; return { from: k.uci.slice(0, 2), to: k.uci.slice(2, 4), color: i ? 'y' : 'b', op: i ? .6 : .85 }; }));
  },
  refresh() {
    holdHeight();
    const f = this.file(); if (!f) return; const t = f.tree; if (!t.nodes[this.nodeId]) this.nodeId = 'root';
    const n = t.nodes[this.nodeId];
    this.refreshBoard(); this._treeOnly();
    const ta = $('#rep-note'); if (ta && document.activeElement !== ta) ta.value = n.note || '';
    // ✎ the notes box shows when this move has a note (or you pressed Add note / turned it always-on in Settings)
    if (ta) { const show = !!(n.note || Store.S.showNotes || this._noteOpen === n.id || document.activeElement === ta); ta.style.display = show ? '' : 'none'; $('#rep-addnote').style.display = show ? 'none' : ''; }
    $('#rep-auto-v').innerHTML = autoHtml(n);
    const same = (repIndex().get(fenKey(n.fen)) || []).filter(h => !(h.file.id === f.id && h.node.id === n.id) && h.node.id !== 'root');
    $('#rep-trans').innerHTML = same.length && n.parent ? '↔ <b>Transposition</b> — this exact position is also in: ' + same.slice(0, 4).map((h, i) => `<a href="#" data-tr="${i}">${h.file.id === f.id ? 'this file' : esc(h.file.name)} (via ${esc(sanLine(h.file.tree, pathTo(h.file.tree, h.node.id).slice(1)).slice(-60))})</a>`).join(', ') : '';
    $$('[data-tr]', $('#rep-trans')).forEach(a => a.onclick = e => { e.preventDefault(); const h = same[+a.dataset.tr]; this.fileId = h.file.id; this.nodeId = h.node.id; this.renderAll(); });
    const mover = n.parent ? (stm(t.nodes[n.parent].fen)) : null;
    if ($('#rep-note-h')) $('#rep-note-h').textContent = n.parent ? `Notes after ${fullmove(t.nodes[n.parent].fen)}${mover === 'w' ? '.' : '…'} ${n.san}` : 'Notes for this opening (start position)';
    const yourTurn = stm(n.fen) === f.color;
    const tw = twinOf(t, n.id);
    const kids = (tw ? t.nodes[tw] : n).children.map(c => t.nodes[c].san);
    if (tw) { $('#rep-hint').innerHTML = `↔ <b>Transposes</b> into your line <a href="#" id="rep-twin">${esc(sanLine(t, pathTo(t, tw).slice(1)).slice(-70))}</a> — it continues with <b>${kids.map(esc).join(', ')}</b>. Play one of these to follow it (no duplicate moves are added); drills continue through it too.`; $('#rep-twin').onclick = e => { e.preventDefault(); this.nodeId = tw; this.refresh(); }; }
    else $('#rep-hint').innerHTML = yourTurn
      ? (kids.length ? `Your move here: <b>${esc(kids[0])}</b>${kids.length > 1 ? ` (also: ${kids.slice(1).map(esc).join(', ')})` : ''}. Drills will accept any of these.` : `<span style="color:var(--inacc)">Your move — add the move you want to play here.</span>`)
      : (kids.length ? `Opponent replies you've prepared: ${kids.map(esc).join(', ')}.` : `Opponent to move — add the replies you expect (check the explorer for the most common ones).`);
    this.engine.show(n.fen);
    this.explorer.show(n.fen, new Set(kids));
  },
  async newFile() {
    const r = await modal('New opening file', `
      <label>Name</label><input type="text" id="nf-name" placeholder="e.g. Italian Game, Sicilian Najdorf, London System">
      <label>I play this as</label><select id="nf-color"><option value="w">White</option><option value="b">Black</option></select>
      <label>Description (optional)</label><textarea id="nf-desc" rows="2" placeholder="Main ideas, why you play it…"></textarea>
      <label>File starts after these moves (optional) — any number of half-moves, e.g. "1. e4" or "1. e4 c5 2. Nf3"</label><input type="text" id="nf-moves" placeholder="leave blank to start from the initial position">
      <div class="small muted" style="margin-top:4px">Drills skip straight to this point. You can change it later with "Start file at current move".</div>`,
      [{ label: 'Cancel', value: null }, { label: 'Create', cls: 'primary', onClick: box => { if (!$('#nf-name', box).value.trim()) { toast('Give it a name'); return false; } box._v = { name: $('#nf-name', box).value.trim(), color: $('#nf-color', box).value, desc: $('#nf-desc', box).value.trim(), moves: $('#nf-moves', box).value.trim() }; }, value: 'ok' }]);
    if (r !== 'ok') return;
    const v = $('#modal-box')._v;
    const f = { id: uid(), name: v.name, color: v.color, desc: v.desc, created: Date.now(), tree: newTree() };
    let nid = 'root';
    if (v.moves) { const r = importPgnIntoTree(f.tree, v.moves, 'root', false); if (r.errors) toast('Some starting moves could not be read'); nid = mainEnd(f.tree, 'root'); if (nid !== 'root') f.startId = nid; }
    Store.data.files.push(f); Store.save();
    this.fileId = f.id; this.nodeId = nid; this.renderAll();
    toast('File created — now play moves on the board to build lines');
  },
  async editFile() {
    const f = this.file();
    const mp = modal('Edit file', `
      <label>Name</label><input type="text" id="ef-name" value="${esc(f.name)}">
      <label>I play this as</label><select id="ef-color"><option value="w" ${f.color === 'w' ? 'selected' : ''}>White</option><option value="b" ${f.color === 'b' ? 'selected' : ''}>Black</option></select>
      <label>Description</label><textarea id="ef-desc" rows="3">${esc(f.desc || '')}</textarea>
      <div class="row" style="margin-top:12px"><button class="small" id="ef-reset">Reset drill progress</button><button class="small danger" id="ef-del">Delete this file</button></div>`,
      [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', onClick: box => { box._v = { name: $('#ef-name', box).value.trim() || f.name, color: $('#ef-color', box).value, desc: $('#ef-desc', box).value }; }, value: 'ok' }]);
    const close = () => $('#modal').classList.remove('on');
    $('#ef-del').onclick = () => {
      const b = $('#ef-del');
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = `Click again to permanently delete "${f.name}"`; b.style.background = 'var(--blun)'; b.style.color = '#fff'; return; }
      Store.data.files = Store.data.files.filter(x => x.id !== f.id); Store.save();
      close(); this.fileId = Store.data.files[0]?.id || null; this.nodeId = this.file() ? fileStart(this.file()) : 'root';
      this.renderAll(); toast(`Deleted "${f.name}"`);
    };
    $('#ef-reset').onclick = () => {
      const b = $('#ef-reset');
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Click again to reset all drill progress for this file'; return; }
      for (const n of Object.values(f.tree.nodes)) delete n.srs;
      Store.save(); b.textContent = '✓ Drill progress reset'; b.disabled = true; this.renderFiles();
    };
    const r = await mp;
    if (r === 'ok') { const v = $('#modal-box')._v; Object.assign(f, v); Store.save(); this.renderAll(); }
  },
  importPgn() {
    const f = this.file();
    modal('Import PGN into "' + f.name + '"', `<p class="small muted">Paste PGN — single games or full studies with variations and comments (e.g. exported from a Lichess study or Chessable). Lines are merged into this file; comments become notes. Moves are added from the start position.</p>
      <textarea id="ip-t" rows="10" placeholder="1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) Bc5 {Main idea: ...}"></textarea>
      <label><input type="checkbox" id="ip-c" checked style="width:auto"> Import comments as notes</label>
      <label>Or load a .pgn file</label><input type="file" id="ip-f" accept=".pgn,.txt">`,
      [{ label: 'Cancel' }, {
        label: 'Import', cls: 'primary', onClick: async box => {
          let txt = $('#ip-t', box).value; const file = $('#ip-f', box).files[0]; if (file) txt += '\n' + await file.text();
          if (!txt.trim()) { toast('Nothing to import'); return false; }
          // split multiple games by blank line before [Event or by result tokens
          const games = txt.split(/\n\s*\n(?=\s*\[)/);
          let tot = { added: 0, errors: 0 };
          for (const g of games) { const r = importPgnIntoTree(f.tree, g, 'root', $('#ip-c', box).checked); tot.added += r.added; tot.errors += r.errors; }
          Store.save(); this.refresh(); this.renderFiles();
          toast(`Imported ${tot.added} new moves${tot.errors ? ` (${tot.errors} unreadable moves skipped)` : ''}`, 4000);
        }
      }]);
  },
  exportFile() {
    const f = this.file();
    const pgn = treeToPgn(f.tree, { Event: f.name, White: f.color === 'w' ? 'Me' : '?', Black: f.color === 'b' ? 'Me' : '?', Annotator: 'Opening Lab' });
    modal('Export "' + f.name + '"', `<p class="small muted">PGN with all variations and notes — works in Lichess studies, ChessBase, etc.</p><textarea rows="10" readonly id="ex-t">${esc(pgn)}</textarea>`,
      [{ label: 'Copy', onClick: () => { copyText(pgn); return false; } }, { label: 'Download .pgn', onClick: () => { download(f.name.replace(/[^\w\- ]+/g, '') + '.pgn', pgn); return false; } }, { label: 'Close', cls: 'primary' }]);
  },
  loadSample() { Library.addStarter('lib-italian'); },
  _oldSample() {
    const f = { id: uid(), name: 'Italian Game (example)', color: 'w', desc: 'Example file to show how things work — edit or delete it any time.', created: Date.now(), tree: newTree() };
    importPgnIntoTree(f.tree, `{Aim for quick development, castle, and pressure on f7.}
1. e4 e5 2. Nf3 Nc6 3. Bc4 {The Italian: bishop eyes f7.}
3... Bc5 (3... Nf6 {Two Knights Defense.} 4. d3 {Calm and solid: protect e4, avoid sharp lines.} Be7 5. O-O O-O 6. Re1 {Support e4 and prepare c3 / Nbd2.})
4. c3 {Prepare d4 to take the center.} Nf6 5. d3 {Slow "Giuoco Pianissimo" setup: keep tension, build up.} d6 (5... O-O 6. O-O d5 {Black breaks in the center.} 7. exd5 Nxd5 8. Re1 {Pressure on e5.}) 6. O-O O-O 7. Re1 a6 8. Bb3 {Tuck the bishop away from ...Na5 / ...d5 hits.} Ba7 9. Nbd2 {Plan: Nf1–g3, h3, and a later d4.}`, 'root', true);
    Store.data.files.push(f); Store.save(); this.fileId = f.id; this.nodeId = 'root'; this.renderAll();
  },
  onShow() { this.renderAll(); },
  onHide() { this.engine?.stop(); },
};

// ===================================================================
// Drill (spaced repetition on your moves)
// ===================================================================
const PIECE_NAME = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
const pieceOf = san => san.startsWith('O-O') ? 'king' : (PIECE_NAME[san[0]] || 'pawn');
// Mistake notebook: every position you got wrong (drills, game reviews), reviewed like flashcards
// Practice lists only show positions from the 200 most recent games-positions of the sidebar's time control
// (games with a banned opponent left out). Positions you added yourself (no game) always count.
function practiceScope(L) {
  const G = new Map((Store.data.games || []).map(g => [g.id, g])); const tc = Store.S.drTc, per = Store.S.drPer || 'all'; const cut = per === 'all' ? 0 : Date.now() - (+per) * 30.44 * 864e5; // the Drill's own filter (Dec 24)
  return L.filter(x => { if (!x.gid) return true; const g = G.get(x.gid); if (!g) return true; return (tc === 'all' || !tc || g.tc === tc) && (g.end || 0) >= cut && !isBanned(g); })
    .sort((a, b) => (b.gend || b.added || 0) - (a.gend || a.added || 0)).slice(0, 200);
}
// Mistakes trainer (Dec 24): the mistake notebook and the endgame trainer are one list, filtered by phase
const nbPhase = x => isEndgame(x.fen) ? 'end' : (+x.fen.split(' ')[5] || 1) <= 10 ? 'open' : 'mid';
const Notebook = {
  list() { return Store.data.notebook ||= []; },
  active() { return practiceScope(this.list().filter(x => !x.mastered && !x.drop)); },
  add(e) {
    const L = this.list(); const k = fenKey(e.fen);
    const ex = L.find(x => fenKey(x.fen) === k && x.color === e.color);
    if (ex) { ex.played = e.played || ex.played; ex.box = 0; ex.due = Date.now(); ex.lapses = (ex.lapses || 0) + 1; ex.answers = [...new Set([...ex.answers, ...e.answers])]; ex.answerSans = [...new Set([...(ex.answerSans || []), ...(e.answerSans || [])])]; }
    else L.push({ id: uid(), added: Date.now(), box: 0, due: Date.now(), lapses: 0, ...e });
    Store.saveSoon(); setTimeout(() => { if (Cur === 'drill') Drill.onShow(); }, 0);
  },
  due() { const now = Date.now(); return this.active().filter(x => x.due <= now); },
};
// ---- Endgame trainer ----
// endgame = little material left: knights/bishops/rooks/queens on the board add up to 26 points or less
// (e.g. rook + minor each, or queen + pawns), kings and pawns don't count
function isEndgame(fen) {
  let t = 0; for (const ch of fen.split(' ')[0]) t += { n: 3, b: 3, r: 5, q: 9 }[ch.toLowerCase()] || 0;
  return t <= 26;
}
// pull the endgame positions where YOU lost points (Mistake / Blunder / Miss) out of every saved Game Review
// into the mistake notebook (once — progress is never reset). Answer = the engine's best move.
// built-in auto-notes for a starter (opening names, evals next to them, traps) — precomputed, keyed by the moves from the start
function applyLibAuto(tree, L) {
  if (!L.auto) return;
  const walk = (id, path) => { const n = tree.nodes[id]; if (id !== 'root') { const a = L.auto[path.join(' ')]; if (a) n.auto = { ...(n.auto || {}), ...a }; } for (const c of n.children) walk(c, [...path, tree.nodes[c].san]); };
  walk('root', []);
}
function harvestEndgames() {
  const L = Notebook.list(); const have = new Set(L.map(x => fenKey(x.fen) + x.color)); let added = 0;
  // every reviewed game: ⭐ saved games with a Game Review, and games the Insights queue reviewed
  const seen = new Set(); const src = [];
  for (const g of Store.data.savedGames || []) { const R = g.review; if (R?.v === 1 && Array.isArray(R.moves)) { seen.add(g.id); src.push({ g, mv: R.moves.map(m => ({ c: m.c, b: m.b, s: m.s })) }); } }
  for (const g of Store.data.games || []) { const st = Store.data.gstats?.[g.id]; if (isBanned(g) || !st || seen.has(g.id) || st.h !== strHash(g.pgn)) continue; src.push({ g, mv: st.m.map(a => ({ c: CLS_KEYS[a[0]], b: a[3] || null, s: a[4] || null })) }); }
  // each game is only gone through once (per review) — opening Drill used to redo all of them every time
  const H = harvestEndgames.done ||= new Set();
  for (const { g, mv } of src) {
    const hk = g.id + '|' + (g.review ? 'r' : Store.data.gstats?.[g.id]?.h); if (H.has(hk)) continue; if (Harvest.over()) { Harvest.more = true; break; } H.add(hk);
    let P; try { P = fullGame(g); } catch (e) { continue; }
    mv.forEach((m, i) => {
      const fen = P.fens[i]; if (!fen || P.sans[i] == null) return; const col = stm(fen);
      if (col !== g.my || !['mistake', 'blunder', 'miss'].includes(m.c) || !m.b || !isEndgame(fen)) return;
      { const st = g.review ? null : Store.data.gstats?.[g.id]; if (st) { const sg = col === 'w' ? 1 : -1, eb = i === 0 ? st.e0 : st.m[i - 1]?.[2], ea = st.m[i]?.[2]; if (eb != null && ea != null && (winPct(sg * eb) < 20 || winPct(sg * ea) > 80)) return; } } // Dec 24: already lost / still won
      if (have.has(fenKey(fen) + col)) { const ex = L.find(x => !x.gid && x.color === col && fenKey(x.fen) === fenKey(fen)); if (ex) { ex.gid = g.id; ex.gend = g.end; } return; } have.add(fenKey(fen) + col);
      const bs = m.s || tryMove(fen, m.b)?.san; if (!bs) return;
      L.push({ id: uid(), added: Date.now(), box: 0, due: Date.now(), lapses: 0, fen, color: col, answers: [m.b], answerSans: [bs], tol: true, src: 'endgame', gid: g.id, gend: g.end, from: g.my === 'w' ? g.black : g.white, played: P.sans[i] }); added++;
    });
  }
  if (added) Store.saveSoon();
  return added;
}
// Is a position from your games worth drilling? (Dec 24) Not when the game was already lost before the mistake
// (< 20% win chance) or still clearly won after it (> 80%), and only when 1–3 moves are good (within 5% of the best):
// a one-move blunder with dozens of fine moves around it isn't a puzzle.
async function nbWorthIt(e) {
  try {
    const s = e.color === 'w' ? 1 : -1; const r = await ENG.eval.queue(e.fen, { depth: 14, multipv: 5 }); const L = r.lines || []; if (!L.length) return true;
    const w = L.map(l => winPct(s * evalCp(l))); if (w[0] < 20) return false;
    if (e.played) { const pm = tryMove(e.fen, e.played); if (pm) { const te = terminalEval(pm.fen); const a = te ? te : (await ENG.eval.queue(pm.fen, { depth: 12 })).lines[0]; if (a && winPct(s * evalCp(a)) > 80) return false; } }
    const good = w.filter(x => x >= w[0] - 5).length; return L.length < 5 || good <= 3;
  } catch (x) { return true; }
}
function endgameList() { return Notebook.active().filter(x => isEndgame(x.fen)); }
// daily progress: answers given and how much of each file you know
function trackProgress(f, ok) {
  const P = Store.data.progress ||= {}; const d = todayStr(); const e = P[d] ||= { ok: 0, bad: 0, files: {} };
  if (ok === true) e.ok++; else if (ok === false) e.bad++;
  if (f && f.tree) { const st = drillStats(f); e.files[f.id] = { l: st.learned, m: st.moves }; }
  Store.saveSoon();
}
const DAY = 864e5; const BOX_INT = [0, 0.5, 2, 5, 12, 30, 75]; // days
function userNodesOfLine(f, line, skip = 0) { return line.slice(skip + 1).filter(id => moverColor(f.tree, f.tree.nodes[id]) === f.color); }
// line priority: set on a move, applies to everything after it (nearest flag wins)
function effPrio() { return 'normal'; } // line priority (Must know / Rare) was removed — every line is drilled the same
const PRIO_W = { must: 3, normal: 1, rare: 0.3 };
// 💤 Rest: a resting file stays in Repertoire and the Openings tree as normal, but is left out of drills and of what
// counts as "your prep"; its review schedule is frozen and shifted forward by the rest time when it wakes up.
const awake = F => F.filter(f => !f.rest);
function setRest(f, on) {
  if (on) { f.rest = Date.now(); }
  else if (f.rest) { const d = Date.now() - f.rest; for (const n of Object.values(f.tree.nodes)) if (n.srs?.due) n.srs.due += d; delete f.rest; }
  Store.save(); Drill._gd = null;
}
function drillStats(f) {
  const sid = fileStart(f);
  const lines = allLines(f.tree, sid).filter(l => l.length > 1);
  const sub = []; (function walk(id) { for (const c of f.tree.nodes[id].children) { sub.push(f.tree.nodes[c]); walk(c); } })(sid);
  const uNodes = sub.filter(n => moverColor(f.tree, n) === f.color);
  const cnt = { green: 0, yellow: 0, red: 0, grey: 0 }; for (const n of uNodes) cnt[moveStatus(n)]++;
  const learned = cnt.green;
  const due = uNodes.filter(n => !n.srs || n.srs.due <= Date.now()).length;
  const reviewDue = uNodes.filter(n => n.srs && n.srs.due <= Date.now()).length; // seen before and due again
  return { lines: lines.length, moves: uNodes.length, learned, due, reviewDue, ...cnt, pct: uNodes.length ? Math.round(learned / uNodes.length * 100) : 0 };
}
const todayStr = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function streakInfo() { const s = Store.data.streak || { last: null, count: 0, best: 0 }; const y = todayStr(new Date(Date.now() - DAY)); const alive = s.last === todayStr() || s.last === y; return { count: alive ? s.count : 0, best: s.best || 0, today: s.last === todayStr() }; }
function markPracticed() {
  const s = Store.data.streak || { last: null, count: 0, best: 0 }; const t = todayStr(); if (s.last === t) return;
  s.count = s.last === todayStr(new Date(Date.now() - DAY)) ? s.count + 1 : 1; s.last = t; s.best = Math.max(s.best || 0, s.count); Store.data.streak = s; Store.save();
}
const Drill = {
  sel: null, mode: 'test', order: 'seq', timer: 0, dailyCap: 36, line: null, f: null, pos: 0, failed: false, active: false, stats: { ok: 0, bad: 0, lines: 0 }, waiting: false,
  file() { return this.f || this.selFiles()[0] || null; },
  selFiles() {
    const F = awake(Store.data.files); const s = this.sel || '';
    if (s.startsWith('file:')) return Store.data.files.filter(f => f.id === s.slice(5));
    if (s === 'all:w') return F.filter(f => f.color === 'w');
    if (s === 'all:b') return F.filter(f => f.color === 'b');
    if (s === 'daily' || s === 'all') return F;
    if (['puz', 'mate', 'tac', 'egc'].includes(s)) return []; // practice drills don't use your files
    if (s === 'notebook' || s === 'endgame' || s === 'prep') return F.length ? F : [{ id: '_nb', color: 'w', tree: newTree(), name: 'Notebook' }];
    if (s === 'scout') { const ids = new Set(Scout.items().map(x => x.f.id)); return Store.data.files.filter(f => ids.has(f.id)); }
    if (s === 'games') { const ids = new Set([...this.gameDevs().values()].map(d => d.f.id)); return F.filter(f => ids.has(f.id)); }
    return [];
  },
  init() {
    const v = $('#v-drill');
    v.innerHTML = boardBlock('drill') + `<div class="side" id="dr-side">
      <div class="card" id="dr-main"><h3>Drill <span class="sp"></span><span id="dr-streak" class="small" style="text-transform:none;letter-spacing:0"></span></h3>
        <div class="gm-tabs dr-tabs"><button data-dt="open">🎯 Openings</button><button data-dt="prac">🧩 Practice</button></div>
        <details id="dr-pick" open><summary><span class="small muted">Drilling:</span> <b id="dr-cur"></b><span class="dr-tog small muted"></span></summary><div id="dr-opts" class="dr-opts"></div></details>
        <div id="dr-popts" class="row" style="margin-top:8px;display:none"></div>
        <div id="dr-gf" class="row" style="margin-top:6px;display:none;gap:6px;align-items:center"><span class="small muted">Games</span><select id="dr-gtc" class="small">${TC_OPTS}</select><select id="dr-gper" class="small">${PER_OPTS}</select></div>
        <div id="dr-oopts">
        <div class="row" style="margin-top:8px">
          <label class="small"><input type="radio" name="drm" value="learn"> Learn <span class="muted">(shows the move)</span></label>
          <label class="small"><input type="radio" name="drm" value="test" checked> Test</label>
          <label class="small"><input type="radio" name="drm" value="weak"> Weak spots only</label>
        </div>
        <div class="row" style="margin-top:6px"><span class="small muted">Order</span>
          <label class="small"><input type="radio" name="dro" value="seq" checked> In order <span class="muted">(continues where lines split)</span></label>
          <label class="small"><input type="radio" name="dro" value="rand"> 🎲 Random lines</label>
        </div>
        <div class="row" style="margin-top:6px"><span class="small muted">⏱ Timer</span>
          <select id="dr-timer" class="small"><option value="0">Off</option><option value="3">3 s per move</option><option value="5">5 s per move</option><option value="10">10 s per move</option></select>
          <span class="small muted">— running out counts as a miss (builds blitz-speed recall)</span></div>
        </div>
        <div class="row" style="margin-top:10px"><button class="primary" id="dr-start">▶ Start</button><button id="dr-hint">💡 Hint</button><button id="dr-prev" title="Go back to the line you did before">⏮ Previous line</button><button id="dr-skip" title="Move on to the next line">Next line ⏭</button><button id="dr-rand" title="Jump to a random line now">🎲 Random line</button>
          <label class="small" style="margin-left:auto"><input type="checkbox" id="dr-ev" ${Store.S.drillEval !== false ? 'checked' : ''}> Eval bar</label></div>
        <div style="margin-top:10px"><div id="dr-prog"></div><div class="small muted" id="dr-progt" style="margin-top:4px"></div></div>
      </div>
      <div class="card" id="dr-poscard"><h3>Position</h3><div id="dr-from" class="dr-from" style="display:none"></div><div class="status" id="dr-status">Pick what to drill and press Start.</div><div class="prog" id="dr-tbar" style="margin-top:8px;display:none"><div style="background:var(--inacc)"></div></div><div id="dr-msg" class="small muted" style="margin-top:4px"></div><div id="dr-note"></div><div id="dr-look" style="display:none;margin-top:8px"><button class="small" id="dr-lookb" title="Open this position in Analyze with the engine: the best move and your move side by side">🔍 Look in Analysis</button></div></div>
      <div class="card small muted" id="dr-howcard"><h3>ℹ How it works</h3> the app plays your opponent's moves from your files; you play yours. Moves you get right come back less often (spaced repetition); misses come back right away. Any move in your file counts as correct. <b>📅 Daily review</b> collects the most urgent moves due today (up to 36 a day) from all your files — do it daily to keep your 🔥 streak. Lines marked "Must know" in Repertoire come up 3× as often, "Rare" ones less.</div>
    </div>`;
    this.board = new Board($('#drill-board'), { onMove: u => this.onUser(u), movable: () => this.active && !this.waiting && this.view == null });
    // Dec 24: puzzles and endgames move the board without Drill.show() — keep the eval bar on the position actually shown
    { const set0 = this.board.set.bind(this.board); this.board.set = (fen, ...r) => { const out = set0(fen, ...r); if (Practice.running?.()) this.ev(fen); return out; }; }
    $('#drill-nav').innerHTML = `<button data-a="start" title="First move of the line">⏮</button><button data-a="back" title="Previous move (←)">◀</button><button data-a="fwd" title="Next move (→)">▶</button><button data-a="end" title="Back to where you are (↓)">⏭</button><button data-a="flip" title="Flip board">⇅</button>`;
    $('#drill-nav').onclick = e => { const a = e.target.closest('button')?.dataset.a; if (a === 'flip') { this.board.flip(); this.ev(this.board.fen); } else if (a) this.nav(a); };
    $('#dr-prev').onclick = () => this.prevLine();
    $('#dr-ev').onchange = e => { Store.S.drillEval = e.target.checked; Store.save(); $('#drill-eval').classList.toggle('hide', !e.target.checked); if (e.target.checked) this.ev(this.board.fen); else ENG._live?.stop(); };
    if (Store.S.drillEval === false) $('#drill-eval').classList.add('hide');
    $('#dr-start').onclick = () => this.start();
    $$('[data-dt]', v).forEach(b => b.onclick = () => { Store.S.drillTab = b.dataset.dt; Store.save(); if (!this.opts?.some(o => o.v === this.sel && o.grp === b.dataset.dt)) { this.sel = null; this.stop(); } this.renderPick(); });
    $('#dr-hint').onclick = () => {
      if (!this.active) return;
      if (Practice.running()) { Practice.hint(); return; }
      if (this.nb) { this.nbTries++; this.hl = Math.min(2, this.hl + 1); this.showHintLevel(); return; }
      if (this.mode === 'learn') { this.hint(true); return; }
      if (!this.failed) { this.failed = true; (this.fails ||= new Set()).add(this.pos); }
      this.hl = Math.min(2, (this.hl || 0) + 1); this.showHintLevel();
      const exp = this.f.tree.nodes[this.line[this.pos + 1]];
      $('#dr-msg').innerHTML = this.hl >= 2 ? `Your file plays <b>${esc(exp.san)}</b>.` : `Hint: it's a <b>${pieceOf(exp.san)}</b> move (highlighted). Press Hint again to see the move.`;
    };
    $('#dr-skip').onclick = () => { if (this.active) { (this.done ||= new Set()).add(this.f.id + ':' + fenKey(this.f.tree.nodes[this.line[this.line.length - 1]].fen)); this.completed = false; this.nextLine(); } };
    $('#dr-opts').onclick = e => { const b = e.target.closest('[data-sel]'); if (!b) return; this.sel = b.dataset.sel; this.stop(); this.f = null; this.showFrom(); this.renderPick(); this.renderProg(); const f = this.file(); this.board.setOrientation(f?.color || 'w'); this.board.set(START); $('#dr-status').textContent = 'Press Start.'; $('#dr-msg').textContent = ''; };
    $$('input[name=drm]').forEach(r => r.onchange = () => { this.mode = r.value; });
    $$('input[name=dro]').forEach(r => r.onchange = () => { this.order = r.value; });
    $('#dr-timer').onchange = e => { this.timer = +e.target.value; };
    $('#dr-rand').onclick = () => { if (!this.selFiles().length) { toast('Create an opening file first'); return; } if (!this.active) this.stats = { ok: 0, bad: 0, lines: 0 }; this.completed = false; this.nextLine(true); };
  },
  selectFile(id) { this.sel = 'file:' + id; this.stop(); this.f = null; },
  // positions where you left your file in a Chess.com game you then lost
  gameDevs() {
    const sig = repSig();
    const fk = Store.S.drTc + '|' + Store.S.drPer;
    const fg = filteredGames(false, Store.S.drTc, Store.S.drPer);
    if (this._gd && this._gd.sig === sig && this._gd.fk === fk && this._gd.n === fg.length) return this._gd.map;
    const map = new Map();
    for (const g of fg) {
      if (g.res !== 'L') continue;
      const p = Games.prepOf(g); if (p.status !== 'dev' || !p.hits) continue;
      for (const h of p.hits) {
        const f = Store.data.files.find(x => x.id === h.fileId); if (!f || !f.tree.nodes[h.nodeId]) continue;
        const pid = f.tree.nodes[h.nodeId].parent; const key = f.id + ':' + pid;
        const d = map.get(key) || { f, pid, expect: new Set(), games: [] };
        d.expect.add(h.nodeId); if (!d.games.some(x => x.id === g.id)) d.games.push({ id: g.id, played: p.played, opp: g.my === 'w' ? g.black : g.white, end: g.end, url: g.url });
        map.set(key, d);
      }
    }
    this._gd = { sig, fk, n: fg.length, map }; return map;
  },
  startGames() { this.sel = 'games'; this.stop(); this.f = null; switchView('drill'); this.start(); },
  startNotebook() { this.sel = 'notebook'; this.stop(); this.f = null; switchView('drill'); this.start(); },
  startNotebookEntry(id) { this.nbFocus = id; this.startNotebook(); },
  startDaily() { this.sel = 'daily'; this.stop(); this.f = null; switchView('drill'); this.start(); },
  stop() { this.active = false; this._po = null; this.clearTimer(); Practice.stop(); },
  onShow() {
    const F = awake(Store.data.files); const opts = [];
    if (!F.length) { this.sel = null; }
    else {
      const due = F.reduce((a, f) => a + drillStats(f).reviewDue, 0);
      opts.push({ grp: 'open', v: 'daily', ic: '📅', t: 'Daily review', d: `up to ${this.dailyCap} today · ${due} due` });
      { let more = Harvest.slice(harvestEndgames); if (GameMoves.ready()) more = Harvest.slice(harvestPrep) || more; if (more) Harvest.run(() => { if (Cur === 'drill' && !this.active && !Practice.mode) this.onShow(); }); }
      if (false) { const eg = endgameList(); opts.push({ grp: 'prac', v: 'endgame', ic: '♟', t: 'Endgame trainer', d: eg.length ? `${eg.filter(x => x.due <= Date.now()).length} due of ${eg.length} position${eg.length === 1 ? '' : 's'} from your games` : 'review your games to fill this' }); }
      const nbAll = Notebook.active().length; opts.push({ grp: 'prac', v: 'notebook', ic: '📓', t: 'Mistakes', d: `${Notebook.due().length} due of ${nbAll} position${nbAll === 1 ? '' : 's'} · incl. endgames` });
      if (Store.data.games.length && !GameMoves.ready()) { opts.push({ grp: 'open', v: 'games', ic: '📉', t: 'Left prep in lost games', d: 'checking your games…' }); GameMoves.warm().then(() => { if (Cur === 'drill' && !this.active && GameMoves.ready()) this.onShow(); }); }
      else if (Store.data.games.length) { const gd = this.gameDevs(); const ng = new Set([...gd.values()].flatMap(d => d.games.map(x => x.id))).size; opts.push({ grp: 'open', v: 'games', ic: '📉', t: 'Left prep in lost games', d: `${gd.size} position${gd.size === 1 ? '' : 's'} · ${ng} game${ng === 1 ? '' : 's'}` }); }
      if (Scout.data) opts.push({ grp: 'open', v: 'scout', ic: '🔍', t: 'vs ' + Scout.data.user, d: `${Scout.lineCount()} of your lines they reach` });
      const nw = F.filter(f => f.color === 'w').length, nbk = F.length - nw;
      if (nw && nbk) opts.push({ grp: 'open', v: 'all', ic: '♔♚', t: 'Both colors', d: `all ${F.length} files` });
      if (nw) opts.push({ grp: 'open', v: 'all:w', ic: '♔', t: 'All White files', d: `${nw} file${nw === 1 ? '' : 's'}` });
      if (nbk) opts.push({ grp: 'open', v: 'all:b', ic: '♚', t: 'All Black files', d: `${nbk} file${nbk === 1 ? '' : 's'}` });
      for (const f of Store.data.files) { const st = drillStats(f); opts.push({ grp: 'open', v: 'file:' + f.id, ic: f.color === 'w' ? '♔' : '♚', t: (f.rest ? '💤 ' : '') + f.name, d: f.rest ? 'resting — only drilled when you pick it' : `${st.lines} lines · ${st.due} due`, f, st }); }
      // 🧩 Practice
      { const pl = PrepNb.active(); opts.push({ grp: 'prac', v: 'prep', ic: '📍', t: 'Left my prep', d: pl.length ? `${PrepNb.due().length} due of ${pl.length} — your file had a move, you played another` : 'moves where you left your file' }); }
      { const own = ownPuzzles(); opts.push({ grp: 'prac', v: 'puz', ic: '🧩', t: 'Puzzles from your games', d: own.length ? `${own.length} tactics you missed` : 'fills in from Insights reviews' }); }
      opts.push({ grp: 'prac', v: 'mate', ic: '♚', t: 'Checkmate drills', d: `Lichess puzzles · your rating ${Practice.rating('mate')}` });
      opts.push({ grp: 'prac', v: 'tac', ic: '⚔', t: 'Tactics drills', d: `Lichess puzzles · your rating ${Practice.rating('tac')}` });
      { const pr = Store.data.egc || { unlocked: 0 }; opts.push({ grp: 'prac', v: 'egc', ic: '🏁', t: 'Convert the win', d: `winning endgames vs Stockfish · level ${Math.min(pr.unlocked, EG_LEVELS.length - 1) + 1} of ${EG_LEVELS.length}` }); }
      if (!opts.some(o => o.v === this.sel)) this.sel = null;
    }
    this.opts = opts; this.renderPick();
    this.renderProg();
    if (!this.active) { const f = this.file(); this.board.setOrientation(f?.color || 'w'); this.board.set(START); }
  },
  renderPick() {
    const tab = Store.S.drillTab || 'open';
    $$('.dr-tabs [data-dt]').forEach(b => b.classList.toggle('on', b.dataset.dt === tab));
    const O = (this.opts || []).filter(o => (o.grp || 'open') === tab), cur = O.find(o => o.v === this.sel);
    $('#dr-oopts').style.display = tab === 'open' ? '' : 'none'; this.renderPopts(tab);
    // the Drill's own games filter — only for the drills built from your games (Dec 24)
    { const gf = $('#dr-gf'); if (gf) { gf.style.display = ['games', 'notebook', 'prep'].includes(this.sel) ? '' : 'none'; $('#dr-gtc').value = Store.S.drTc || 'all'; $('#dr-gper').value = Store.S.drPer || 'all';
      $('#dr-gtc').onchange = $('#dr-gper').onchange = () => { Store.S.drTc = $('#dr-gtc').value; Store.S.drPer = $('#dr-gper').value; Store.save(); this._gd = null; this.stop(); this.onShow(); }; } }
    $('#dr-cur').textContent = cur ? `${cur.ic} ${cur.t}` : (O.length ? 'nothing yet — pick below' : '— create a file in Repertoire first —');
    const box = o => `<button class="dr-opt${o.v === this.sel ? ' on' : ''}${o.f ? ' f' + o.f.color : ''}" data-sel="${esc(o.v)}" title="${esc(o.t)}"><span class="dr-ic">${o.ic}</span><span class="dr-t">${esc(o.t)}</span><span class="dr-d">${esc(o.d)}</span>${o.st ? segBar(o.st, false) : ''}</button>`;
    // single files (Dec 24): all White files, then all Black files, then the resting ones at the bottom
    const F = O.filter(o => o.f), single = [...F.filter(o => !o.f.rest && o.f.color === 'w'), ...F.filter(o => !o.f.rest && o.f.color !== 'w'), ...F.filter(o => o.f.rest && o.f.color === 'w'), ...F.filter(o => o.f.rest && o.f.color !== 'w')];
    const groups = tab === 'prac' ? [[O, '']] : [[O.filter(o => !o.f), ''], [single.filter(o => !o.f.rest), 'Single files'], [single.filter(o => o.f.rest), '💤 Resting']];
    $('#dr-opts').innerHTML = groups.filter(([g]) => g.length).map(([g, lab]) => `${lab ? `<div class="dr-gl small muted">${lab}</div>` : ''}<div class="dr-grid">${g.map(box).join('')}</div>`).join('');
  },
  // choices for the picked Practice drill (puzzle type, mate pattern, endgame level)
  renderPopts(tab) {
    const el = $('#dr-popts'); const s = this.sel;
    if (tab === 'prac' && s === 'notebook') {
      el.style.display = ''; const ph = Store.S.nbPhase || 'all';
      el.innerHTML = `<span class="small muted">Phase</span> <span class="nbph">${[['all', 'All'], ['open', 'Opening'], ['mid', 'Middlegame'], ['end', 'Endgame']].map(([v, t]) => `<button class="small${ph === v ? ' on' : ''}" data-nbph="${v}">${t}</button>`).join('')}</span>`;
      $$('[data-nbph]', el).forEach(b => b.onclick = () => { Store.S.nbPhase = b.dataset.nbph; Store.save(); this.renderPopts(tab); if (this.active && this.sel === 'notebook') this.nextNb(); });
      return;
    }
    if (tab !== 'prac' || !['puz', 'mate', 'tac', 'egc'].includes(s)) { el.style.display = 'none'; return; }
    el.style.display = '';
    const sel = (id, list, val) => `<select id="${id}" class="small">${list.map(([v, t]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    if (s === 'puz') el.innerHTML = `<span class="small muted">Type</span> ${sel('dr-pt', OWN_MOTIFS, Store.S.ownMotif || 'all')}`;
    if (s === 'mate') el.innerHTML = `<span class="small muted">Pattern</span> ${sel('dr-pt', LI_THEMES.mate, Store.S.mateTheme || 'mate')} <span class="small muted">needs internet</span>`;
    if (s === 'tac') el.innerHTML = `<span class="small muted">Type</span> ${sel('dr-pt', LI_THEMES.tac, Store.S.tacTheme || 'mix')} <span class="small muted">needs internet</span>`;
    if (s === 'egc') { const pr = Store.data.egc || { unlocked: 0, wins: {} }; el.innerHTML = `<span class="small muted">Level</span> ${sel('dr-pt', EG_LEVELS.map((l, i) => [String(i), `${i + 1}. ${l.name}${i > pr.unlocked ? ' 🔒' : pr.wins?.[i] ? ' ✓' : ''}`]), String(this.egLevel ?? Math.min(pr.unlocked, EG_LEVELS.length - 1)))}`; }
    $('#dr-pt').onchange = e => { const v = e.target.value; if (s === 'puz') Store.S.ownMotif = v; if (s === 'mate') Store.S.mateTheme = v; if (s === 'tac') Store.S.tacTheme = v; if (s === 'egc') { const pr = Store.data.egc || { unlocked: 0 }; if (+v > pr.unlocked) { toast('Win the level before it first'); e.target.value = String(this.egLevel ?? pr.unlocked); return; } this.egLevel = +v; } Store.save(); };
  },
  // which file the current line comes from (when drilling several files), with a shortcut to open it
  showFrom() {
    const el = $('#dr-from'); const f = this.f;
    if (!f || this.nb || f.id === '_nb' || this.sel?.startsWith('file:')) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.innerHTML = `<span class="small muted">From</span> <span class="pill ${f.color}">${f.color === 'w' ? '♔ White' : '♚ Black'}</span> <b>${esc(f.name)}</b> <button class="small" id="dr-goto" style="margin-left:auto">Open in Repertoire ↗</button>`;
    $('#dr-goto').onclick = () => { const id = (this.view != null ? this.line[this.view] : this.line?.[this.pos]) || fileStart(f); Rep.fileId = f.id; Rep.nodeId = f.tree.nodes[id] ? id : fileStart(f); switchView('rep'); Rep.renderAll(); };
  },
  onHide() { this.clearTimer(); ENG._live?.stop(); },
  renderProg() {
    const st = streakInfo();
    $('#dr-streak').innerHTML = st.count ? `🔥 ${st.count}-day streak${st.today ? '' : ' — drill today to keep it!'}` : (st.best ? `<span class="muted">streak lost — best was ${st.best} days</span>` : '');
    const files = this.selFiles(); if (!files.length) { $('#dr-prog').innerHTML = ''; $('#dr-progt').textContent = ''; return; }
    const s = files.map(drillStats).reduce((a, b) => { for (const k of ['lines', 'moves', 'learned', 'due', 'reviewDue', 'green', 'yellow', 'red', 'grey']) a[k] += b[k] || 0; return a; }, { lines: 0, moves: 0, learned: 0, due: 0, reviewDue: 0, green: 0, yellow: 0, red: 0, grey: 0 });
    $('#dr-prog').innerHTML = segBar(s);
    $('#dr-progt').textContent = `${s.moves} of your moves · ${this.sel === 'daily' ? s.reviewDue + ' due for review' : s.due + ' due'} · ${s.lines} lines${files.length > 1 ? ' in ' + files.length + ' files' : ''}` + (this.stats.lines ? ` · this session: ${this.stats.ok} ✓ ${this.stats.bad} ✗` : '');
  },
  items() {
    const out = [];
    if (this.sel === 'scout') return Scout.items();
    const seenIt = new Set();
    if (this.sel === 'games') {
      for (const d of this.gameDevs().values()) {
        const f = d.f; const sid = fileStart(f); const toP = pathTo(f.tree, d.pid).map(n => n.id);
        let pre = toP.indexOf(sid); if (pre < 0) pre = 0;
        for (const e of d.expect) for (const l of allLines(f.tree, e)) { const it = { f, l: [...toP, ...l], pre, gw: d.games.length, dev: d }; if (!seenIt.has(lineKey(f, it.l))) { seenIt.add(lineKey(f, it.l)); out.push(it); } }
      }
      return out;
    }
    for (const f of this.selFiles()) {
      const sid = fileStart(f); const prefix = pathTo(f.tree, sid).map(n => n.id).slice(0, -1);
      for (const l of drillLines(f.tree, sid)) { const full = [...prefix, ...l]; if (userNodesOfLine(f, full, prefix.length).length && !seenIt.has(lineKey(f, full))) { seenIt.add(lineKey(f, full)); out.push({ f, l: full, pre: prefix.length }); } }
    }
    return out;
  },
  pickLine(prev, random) {
    const now = Date.now(); let lines = this.items();
    if (!lines.length) return null;
    const srsOf = x => userNodesOfLine(x.f, x.l, x.pre).map(id => x.f.tree.nodes[id].srs);
    const score = x => srsOf(x).reduce((a, s) => a + (!s ? 3 : s.due <= now ? 2 + (s.box === 0 ? 2 : 0) : 0), 0);
    const w = x => (PRIO_W[effPrio(x.f.tree, x.l[x.l.length - 1])] || 1) * (x.gw ? 1 + x.gw : 1);
    if (this.sel === 'games' && !lines.length) return 'games-none';
    if (this.sel === 'daily') { lines = lines.filter(x => srsOf(x).some(s => s && s.due <= now)); if (!lines.length) return 'daily-done'; lines = lines.sort((a, b) => score(b) - score(a)).slice(0, this.dailyCap); } // a few dozen a day, most urgent first — the rest rolls to tomorrow
    if (this.mode === 'weak') { const wk = lines.filter(x => userNodesOfLine(x.f, x.l, x.pre).some(id => { const nd = x.f.tree.nodes[id]; const st = moveStatus(nd); return st === 'red' || (st === 'yellow' && nd.srs?.lapses); })); if (!wk.length) return 'none'; lines = wk; }
    const same = (a, b) => a && b && a.f === b.f && lineKey(a.f, a.l) === lineKey(b.f, b.l);
    const cur = this.line ? { f: this.f, l: this.line } : null;
    const scored = lines.map(x => ({ ...x, s: (score(x) + Math.random() * 1.5) * w(x) }));
    // every line once per round: lines already done this session wait until the round is over —
    // except lines with a move you just missed, which come back (once) until you get it right
    this.done ||= new Set();
    const key = x => x.f.id + ':' + fenKey(x.f.tree.nodes[x.l[x.l.length - 1]].fen);
    const missDue = x => srsOf(x).some(s => s && s.box === 0 && s.lapses > 0 && s.due <= now);
    const fresh = arr => arr.filter(x => !this.done.has(key(x)) || missDue(x));
    const notCur = arr => arr.filter(x => !same(x, cur) && !same(x, prev));
    const roundPool = arr => {
      let a = fresh(notCur(arr));
      if (!a.length) {
        this.done.clear(); this.newRound = true;
        const last = (this.recent || []).slice(-Math.min(3, Math.floor(arr.length / 2)));
        a = notCur(arr).filter(x => !last.includes(key(x))); if (!a.length) a = notCur(arr);
      }
      return a.length ? a : arr;
    };
    if (random) {
      const u = roundPool(scored);
      let r = Math.random() * u.reduce((a, x) => a + w(x), 0);
      for (const x of u) { r -= w(x); if (r <= 0) return x; } return u[u.length - 1];
    }
    const due = fresh(notCur(scored.filter(x => x.s >= 2)));
    const use = due.length ? due : roundPool(scored);
    if (prev) {
      const lcp = x => { if (x.f !== prev.f) return 0; let i = 0; while (i < x.l.length && i < prev.l.length && fenKey(x.f.tree.nodes[x.l[i]].fen) === fenKey(prev.f.tree.nodes[prev.l[i]].fen)) i++; return i; };
      const best = Math.max(...use.map(lcp));
      if (best > 0) { const near = use.filter(x => lcp(x) === best); near.sort((a, b) => b.s - a.s); return near[0].s > near[near.length - 1].s ? near.filter(x => x.s === near[0].s)[Math.floor(Math.random() * near.filter(x => x.s === near[0].s).length)] : near[Math.floor(Math.random() * near.length)]; }
    }
    use.sort((a, b) => b.s - a.s);
    const top = use.slice(0, Math.max(1, Math.ceil(use.length / 3)));
    return top[Math.floor(Math.random() * top.length)];
  },
  async start() {
    if (!this.sel) { $('#dr-pick').open = true; toast('Pick what to drill first'); return; }
    if (['puz', 'mate', 'tac'].includes(this.sel)) { $('#dr-pick').open = false; Practice.startPuzzle(this.sel); return; }
    if (this.sel === 'egc') { $('#dr-pick').open = false; Practice.startEg(this.egLevel); return; }
    if (this.sel === 'prep') { if (!GameMoves.ready()) await GameMoves.warm(); await new Promise(r => Harvest.run(r)); $('#dr-pick').open = false; this.stats = { ok: 0, bad: 0, lines: 0 }; this.nextNb(); return; }
    if (this.sel === 'games' && !GameMoves.ready()) { $('#dr-status').innerHTML = '<span class="spin"></span> Checking your Chess.com games…'; await GameMoves.warm(); }
    if (!this.selFiles().length) { if (this.sel === 'games') { this.stats = { ok: 0, bad: 0, lines: 0 }; this.line = null; this.nextLine(); return; } toast('Create an opening file first'); return; }
    $('#dr-pick').open = false;
    this.stats = { ok: 0, bad: 0, lines: 0 }; this.line = null; this.f = null; this.completed = false; this.done = new Set(); this.nextLine();
  },
  nextLine(forceRandom) {
    this.clearTimer(); this.nb = null; this.chain = null; this.board.setMarks([]);
    if (this.sel === 'notebook' || this.sel === 'endgame' || this.sel === 'prep') { this.nextNb(); return; }
    const random = forceRandom || this.order === 'rand';
    const prev = this.completed && !random && this.line ? { f: this.f, l: this.line } : null; const prevFails = this.fails || new Set();
    const it = this.pickLine(prev, random);
    if (!it) { $('#dr-status').textContent = 'No lines with your moves yet. Add lines in Repertoire.'; this.active = false; return; }
    if (it === 'none') { $('#dr-status').innerHTML = '<span class="big-ok">No weak spots right now 🎉</span>'; $('#dr-msg').textContent = 'Switch to Test mode to review everything.'; this.active = false; return; }
    if (it === 'games-none') { this.active = false; $('#dr-status').innerHTML = Store.data.games.length ? '<span class="big-ok">No lost games where you left your prep 🎉</span>' : 'Load your Chess.com games in My Games first.'; $('#dr-msg').textContent = Store.data.games.length ? 'Either you stuck to your files, or your losses happened in openings you have no file for (see the Weak spots report in My Games).' : ''; return; }
    if (it === 'daily-done') { this.active = false; $('#dr-status').innerHTML = `<span class="big-ok">✅ Daily review complete!</span>`; $('#dr-msg').innerHTML = `Nothing else is due today${streakInfo().count ? ` — 🔥 ${streakInfo().count}-day streak` : ''}. Come back tomorrow, or pick a file to keep practising.`; Sound.play('end'); this.renderProg(); return; }
    const f = it.f, l = it.l;
    if (this.line) { (this.hist ||= []).push({ f: this.f, l: this.line }); if (this.hist.length > 40) this.hist.shift(); }
    let pos = l.indexOf(fileStart(f)); if (pos < 0) pos = 0;
    let resumed = false;
    if (prev && prev.f === f) {
      let L = 0; while (L < l.length && L < prev.l.length && fenKey(f.tree.nodes[l[L]].fen) === fenKey(prev.f.tree.nodes[prev.l[L]].fen)) L++;
      const branch = L - 1;
      const now = Date.now();
      const pendingMiss = l.slice(pos + 1, branch + 1).some(id => { const nd = f.tree.nodes[id]; return moverColor(f.tree, nd) === f.color && nd.srs && nd.srs.box === 0 && nd.srs.lapses > 0 && nd.srs.due <= now; });
      if (branch > pos && !pendingMiss && ![...prevFails].some(p => p < branch)) { pos = branch; resumed = true; }
    }
    this.f = f; this.line = l; this.pos = pos; this.fails = new Set(); this.completed = false; this.failed = false; this.active = true; this.waiting = false; this.view = null;
    Store.S.lastDrill = { fileId: f.id, name: f.name, at: Date.now() }; Store.saveSoon();
    this.showFrom();
    const sn = f.tree.nodes[this.line[this.pos]];
    this.board.setOrientation(f.color); this.show(sn, true);
    $('#dr-note').innerHTML = '';
    const multi = '';
    $('#dr-msg').innerHTML = multi + (resumed ? `↪ Next branch — continuing after <b>${esc(sanLine(f.tree, pathTo(f.tree, sn.id).slice(1)))}</b>` : (prev && prevFails.size ? 'Starting over from the beginning, since a move before the branch was missed.' : ''));
    if (this.newRound) { this.newRound = false; $('#dr-msg').innerHTML = '🔁 You\'ve done every line — starting a new round. ' + $('#dr-msg').innerHTML; }
    const pr = effPrio(f.tree, l[l.length - 1]); if (pr !== 'normal') $('#dr-msg').innerHTML += ` <span class="tag ${pr === 'must' ? 'mistake' : 'good'}">${pr === 'must' ? 'Must know' : 'Rare'}</span>`;
    this.renderProg();
    this.step();
  },
  cur() { return this.f.tree.nodes[this.line[this.pos]]; },
  // put a node of the current line on the board (and update the eval bar)
  show(n, silent = false) { this.board.set(n.fen, n.uci ? { from: n.uci.slice(0, 2), to: n.uci.slice(2, 4) } : null, false, silent); this.ev(n.fen); },
  ev(fen) {
    const el = $('#drill-eval'); if (Store.S.drillEval === false || !el) return;
    const term = terminalEval(fen); if (term) { setEvalBar(el, term, this.board.orientation); return; }
    const want = fen; this._evFen = fen;
    ENG.live.analyze(fen, { depth: 16, onInfo: lines => { if (this._evFen === want && lines[0]) setEvalBar(el, lines[0], this.board.orientation); } });
  },
  // step back/forward through the moves already played in this line (doesn't change your progress)
  nav(a) {
    if (!this.line) return;
    const max = this.pos; let v = this.view ?? max;
    if (a === 'back') v = Math.max(0, v - 1); else if (a === 'fwd') v = Math.min(max, v + 1); else if (a === 'start') v = Math.max(0, this.line.indexOf(fileStart(this.f))); else if (a === 'end') v = max;
    if (v >= max) { this.view = null; this.show(this.cur(), true); this.restoreArrows(); if (this.active && !this.waiting && !this.failed) this.startTimer(); $('#dr-viewing')?.remove(); return; }
    this.view = v; this.clearTimer();
    const n = this.f.tree.nodes[this.line[v]]; this.show(n, true); this.board.setArrows([]);
    const label = n.parent ? sanLine(this.f.tree, pathTo(this.f.tree, n.id).slice(1)).split(' ').slice(-2).join(' ') : 'the start';
    let tag = $('#dr-viewing'); if (!tag) { tag = document.createElement('div'); tag.id = 'dr-viewing'; tag.className = 'small'; tag.style.cssText = 'margin-top:6px;color:var(--accent)'; $('#dr-status').after(tag); }
    tag.innerHTML = `👀 Looking back at <b>${esc(label)}</b> — press ▶ or ⏭ to return to the drill.`;
  },
  restoreArrows() {
    if (!this.active || !this.line[this.pos + 1]) return;
    const f = this.f, n = this.cur(); const exp = f.tree.nodes[this.line[this.pos + 1]];
    if (moverColor(f.tree, exp) !== f.color) return;
    if (this.mode !== 'learn' && this.hl < 2) { this.showHintLevel(); return; }
    if (this.mode === 'learn' || this.failed) {
      const kids = effNode(f.tree, n).children.map(c => f.tree.nodes[c]).filter(k => moverColor(f.tree, k) === f.color);
      this.board.setArrows((this.mode === 'learn' ? kids : [exp]).map(k => ({ from: k.uci.slice(0, 2), to: k.uci.slice(2, 4), color: k === exp ? 'b' : 'y', op: .7 })));
    }
  },
  prevLine() {
    if (this.nb) { toast('Previous isn\'t available in the notebook'); return; }
    if (!this.hist?.length) { toast('No previous line yet'); return; }
    const p = this.hist.pop(); this.clearTimer();
    const f = p.f, l = p.l; let pos = l.indexOf(fileStart(f)); if (pos < 0) pos = 0;
    this.f = f; this.line = l; this.pos = pos; this.fails = new Set(); this.completed = false; this.failed = false; this.active = true; this.waiting = false; this.view = null;
    this.showFrom();
    this.board.setOrientation(f.color); this.show(f.tree.nodes[l[pos]], true);
    $('#dr-viewing')?.remove(); $('#dr-note').innerHTML = ''; $('#dr-msg').innerHTML = '⏮ Back to the previous line — from the start.';
    this.renderProg(); this.step();
  },
  showNote(n, prefix = '') { $('#dr-note').innerHTML = (n.note ? `<div class="note-view">${prefix}${esc(n.note)}</div>` : '') + (n.auto?.trap || n.auto?.mine ? autoHtml({ auto: { trap: n.auto.trap, mine: n.auto.mine } }) : ''); },
  clearTimer() { clearInterval(this._ti); this._ti = null; const b = $('#dr-tbar'); if (b) b.style.display = 'none'; },
  startTimer() {
    this.clearTimer(); if (!this.timer) return;
    const bar = $('#dr-tbar'), fill = bar.firstElementChild; bar.style.display = '';
    const t0 = performance.now(), dur = this.timer * 1000, pos = this.pos, line = this.line;
    fill.style.transition = 'none'; fill.style.width = '100%';
    this._ti = setInterval(() => {
      const left = Math.max(0, 1 - (performance.now() - t0) / dur); fill.style.width = (left * 100) + '%';
      if (left <= 0) {
        this.clearTimer();
        if (!this.active || this.pos !== pos || this.line !== line || this.waiting) return;
        const exp = this.f.tree.nodes[this.line[this.pos + 1]];
        if (!this.failed) { this._grade(exp, false); this.stats.bad++; const n0 = this.cur(); const kids = effNode(this.f.tree, n0).children.map(c => this.f.tree.nodes[c]).filter(k => moverColor(this.f.tree, k) === this.f.color); const ans0 = kids.length ? kids : [exp]; Notebook.add({ fen: n0.fen, color: this.f.color, answers: ans0.map(k => k.uci), answerSans: ans0.map(k => k.san), src: 'drill', from: this.f.name, played: '(ran out of time)' }); }
        this.fails.add(this.pos); this.failed = true; this.hl = 2; this.board.setMarks([]); Sound.play('bad');
        $('#dr-status').innerHTML = `<span class="big-bad">⏱ Time's up</span>`;
        $('#dr-msg').innerHTML = `Your file plays <b>${esc(exp.san)}</b> here — play it to continue.`;
        this.board.setArrows([{ from: exp.uci.slice(0, 2), to: exp.uci.slice(2, 4), color: 'b' }]); this.renderProg();
      }
    }, 50);
  },
  async step() {
    const f = this.f; const t = f.tree;
    if (this.pos >= this.line.length - 1) {
      this.stats.lines++; this.completed = true; (this.done ||= new Set()).add(this.f.id + ':' + fenKey(this.f.tree.nodes[this.line[this.line.length - 1]].fen)); (this.recent ||= []).push(this.f.id + ':' + fenKey(this.f.tree.nodes[this.line[this.line.length - 1]].fen)); if (this.recent.length > 10) this.recent.shift(); markPracticed(); this.renderProg();
      $('#dr-status').innerHTML = '<span class="big-ok">✓ Line complete</span>';
      $('#dr-msg').textContent = 'Next line in a moment…'; this.waiting = true;
      const myLine = this.line;
      await sleep(1500); if (this.active && this.line === myLine) this.nextLine(); return;
    }
    const next = t.nodes[this.line[this.pos + 1]];
    const mover = moverColor(t, next);
    if (mover !== f.color) {
      this.waiting = true; $('#dr-status').textContent = 'Opponent is moving…';
      const myLine = this.line;
      await sleep(550); if (!this.active || this.line !== myLine || t.nodes[this.line[this.pos + 1]] !== next) return;
      if (this.view != null) { this.view = null; $('#dr-viewing')?.remove(); }
      this.pos++; this.show(next);
      this.waiting = false; if (next.note || next.auto?.trap) this.showNote(next, `<b>After ${esc(next.san)}:</b> `);
      this.step(); return;
    }
    this.waiting = false; this.failed = false; this.hl = 0; this.board.setMarks([]);
    $('#dr-status').textContent = 'Your move' + (this.pos === 0 ? '' : ` — after ${t.nodes[this.line[this.pos]].san}`);
    if (this.sel === 'games') {
      const d = this.gameDevs().get(f.id + ':' + this.line[this.pos]);
      if (d) { const g = d.games[0]; $('#dr-msg').innerHTML = `📉 <b>This is where you left your prep</b> in ${d.games.length} lost game${d.games.length > 1 ? 's' : ''} — e.g. vs ${esc(g.opp)}${g.end ? ' on ' + new Date(g.end).toLocaleDateString() : ''} you played <b>${esc(g.played)}</b>${g.url ? ` (<a href="${esc(g.url)}" target="_blank" rel="noopener">game ↗</a>)` : ''}. What does your file play?`; }
    }
    this.hint(this.mode === 'learn');
    this.startTimer();
  },
  hint(show) {
    if (!this.active) return;
    const f = this.f; const n = this.cur();
    if (!show) { this.board.setArrows([]); return; }
    const kids = effNode(f.tree, n).children.map(c => f.tree.nodes[c]).filter(k => moverColor(f.tree, k) === f.color);
    const exp = f.tree.nodes[this.line[this.pos + 1]];
    this.board.setArrows(kids.map(k => ({ from: k.uci.slice(0, 2), to: k.uci.slice(2, 4), color: k === exp ? 'b' : 'y', op: .7 })));
    if (this.mode !== 'learn') { this.failed = true; (this.fails ||= new Set()).add(this.pos); }
  },
  onUser(uci) {
    if (Practice.running()) { Practice.onUser(uci); return; }
    if (this.nb) { this.nbMove(uci); return; }
    if (!this.active || this.waiting) return;
    const f = this.f; const t = f.tree; const n = this.cur();
    const m = tryMove(n.fen, uci); if (!m) return;
    // a transposed leaf has no children of its own: the correct move lives on its twin
    const eff = effNode(t, n);
    const kid = eff.children.map(c => t.nodes[c]).find(k => k.uci === m.uci);
    this.clearTimer();
    if (kid) {
      this._grade(kid, !this.failed);
      if (kid.id !== this.line[this.pos + 1]) { const sub = allLines(t, kid.id); const pick = sub[Math.floor(Math.random() * sub.length)]; this.line = [...this.line.slice(0, this.pos + 1), ...pick]; }
      this.pos++; this.show(kid, true);
      Sound.play(this.failed ? 'move' : 'ok');
      $('#dr-status').innerHTML = `<span class="big-ok">✓ ${esc(kid.san)}</span>`;
      this.showNote(kid); this.renderProg();
      this.waiting = true; setTimeout(() => { this.waiting = false; if (this.active) this.step(); }, kid.note ? 900 : 350);
    } else {
      const exp = t.nodes[this.line[this.pos + 1]];
      if (!this.failed) {
        this._grade(exp, false); this.stats.bad++;
        const kids = eff.children.map(c => t.nodes[c]).filter(k => moverColor(t, k) === f.color);
        const ans = kids.length ? kids : [exp]; // never create a notebook entry with no answers
        Notebook.add({ fen: n.fen, color: f.color, answers: ans.map(k => k.uci), answerSans: ans.map(k => k.san), src: 'drill', from: f.name, played: m.san });
      }
      (this.fails ||= new Set()).add(this.pos);
      this.failed = true; Sound.play('bad');
      // reveal step by step: 1st miss = highlight the piece, 2nd = show the move (Learn mode always shows it)
      this.hl = this.mode === 'learn' ? 2 : Math.min(2, (this.hl || 0) + 1);
      const reveal = this.hl >= 2;
      this.board.set(m.fen, { from: m.from, to: m.to }, false, true);
      $('#dr-status').innerHTML = `<span class="big-bad">✗ ${esc(m.san)} isn't in your file</span>`;
      $('#dr-msg').innerHTML = `${reveal ? `Your file plays <b>${esc(exp.san)}</b> here.` : `Hint: it's a <b>${pieceOf(exp.san)}</b> move.`} <span class="muted"><span class="spin"></span> checking ${esc(m.san)} with Stockfish…</span>`;
      this.waiting = true; this.renderProg();
      const myLine = this.line, myPos = this.pos;
      const back = () => { if (this.line !== myLine || this.pos !== myPos) return; this.show(n, true); this.showHintLevel(); this.waiting = false; };
      const safety = setTimeout(back, 5000);
      this.judge(n, m, exp, reveal).then(j => {
        clearTimeout(safety);
        if (this.line !== myLine || this.pos !== myPos) return;
        $('#dr-msg').innerHTML = j.html;
        const add = $('#dr-addalt'); if (add) add.onclick = () => { addChild(t, n.id, m.uci); Store.save(); add.outerHTML = '<span class="small" style="color:var(--good)">✓ Added — it will count as correct from now on.</span>'; };
        if (j.refute) { this.board.setArrows([{ from: j.refute.slice(0, 2), to: j.refute.slice(2, 4), color: 'r' }]); setTimeout(back, 1800); }
        else setTimeout(back, 500);
      });
    }
  },
  // ---- mistake notebook: one position at a time, find the right move ----
  async nextNb() {
    if (this.sel === 'endgame') { this.sel = 'notebook'; Store.S.nbPhase = 'end'; } // old link (Insights "train" button) → Mistakes, Endgame
    const pp = this.sel === 'prep'; const NB = pp ? PrepNb : Notebook; const ph = pp ? 'all' : (Store.S.nbPhase || 'all');
    const inPh = x => ph === 'all' || nbPhase(x) === ph; const eg = !pp && ph === 'end';
    let due = NB.due().filter(inPh).sort((a, b) => a.due - b.due);
    // Dec 24: positions from your games are only kept when they are worth drilling — checked once, the first time they come up
    if (!pp) { const tok = this._nbTok = (this._nbTok || 0) + 1; while (due.length && due[0].ok == null && /review|endgame/.test(due[0].src || '')) { $('#dr-status').innerHTML = '<span class="spin"></span> Checking the next position…'; const keep = await nbWorthIt(due[0]); if (tok !== this._nbTok) return; due[0].ok = keep; if (!keep) { due[0].drop = true; due.shift(); } Store.saveSoon(); } }
    if (this.nbFocus) { const f = NB.list().find(x => x.id === this.nbFocus && !x.mastered); this.nbFocus = null; if (f) due = [f, ...due.filter(x => x.id !== f.id)]; }
    this.line = null; this.view = null; $('#dr-viewing')?.remove(); $('#dr-note').innerHTML = '';
    if (!due.length) {
      this.active = false; const L = NB.active().filter(inPh);
      if (pp) {
        $('#dr-status').innerHTML = L.length ? '<span class="big-ok">📍 All caught up 🎉</span>' : '📍 Nothing here yet';
        $('#dr-msg').innerHTML = L.length ? `Next position due ${new Date(L.length ? Math.min(...L.map(x => x.due)) : 0).toLocaleString()}.` : 'When a game reaches a position where your file has a move and you play something else, that position lands here. Fetch your games in <b>My Games</b>.'; return;
      }
      const next = L.length ? Math.min(...L.map(x => x.due)) : null;
      if (eg) {
        $('#dr-status').innerHTML = L.length ? '<span class="big-ok">♟ Endgames clear for now 🎉</span>' : '♟ No endgame positions yet';
        $('#dr-msg').innerHTML = L.length ? `Next endgame due ${new Date(next).toLocaleString()}.` : 'Run <b>Game Review</b> on your games (My Games → save ⭐ → Review). Every endgame where you made a Mistake, Blunder or Miss lands here to practice.'; return;
      }
      $('#dr-status').innerHTML = L.length ? '<span class="big-ok">📓 Notebook clear for now 🎉</span>' : '📓 Your mistake notebook is empty';
      $('#dr-msg').innerHTML = L.length ? `Next position due ${new Date(next).toLocaleString()}.` : 'Positions you get wrong in drills and in Game Reviews of your games land here automatically.'; return;
    }
    $('#dr-from').style.display = 'none';
    const e = due[0]; this.nb = e; this.nbWrong = null; this.chain = null; this.lookFen = null; this.nbTries = 0; this.hl = 0; this.active = true; this.waiting = false; this.failed = false;
    this.board.setOrientation(e.color); this.board.set(e.fen, null, false, true); this.ev(e.fen);
    const src = e.src === 'review' || e.src === 'endgame' ? `your game${e.from ? ' vs ' + esc(e.from) : ''}` : `drilling ${esc(e.from || 'a file')}`;
    $('#dr-status').innerHTML = `${pp ? '📍 Your file plays here — find its move' : isEndgame(e.fen) ? '♟ Endgame — find' : '📓 Find'}${pp ? '' : ' the right move'} for ${e.color === 'w' ? 'White' : 'Black'}`;
    if (pp) { $('#dr-msg').innerHTML = `In your game vs ${esc(e.from || '?')} you played <b>${esc(e.played || '?')}</b> here, but <b>${esc(e.file || 'your file')}</b> goes on. ${due.length - 1} more due. <a href="#" id="dr-nbdel" class="small">remove</a>`; $('#dr-nbdel').onclick = ev => { ev.preventDefault(); Store.data.prepnb = PrepNb.list().filter(x => x.id !== e.id); Store.save(); this.nextNb(); }; this.renderProg(); return; }
    $('#dr-msg').innerHTML = `You got this wrong while ${src}${e.played ? ` (you played <b>${esc(e.played)}</b>)` : ''}. ${due.length - 1} more due. <a href="#" id="dr-nbdel" class="small">remove from notebook</a>`;
    $('#dr-nbdel').onclick = ev => { ev.preventDefault(); Store.data.notebook = Notebook.list().filter(x => x.id !== e.id); Store.save(); this.nextNb(); };
    this.renderProg();
  },
  // Trap of the day: one position, find the punishing move yourself (no arrow unless you ask for hints)
  startTrap(t) {
    const san = (/punish it with (\S+?) \(/.exec(t.text) || [])[1]; const m = san && tryMove(t.fen, san);
    if (!m) { toast('Could not read this trap'); return; }
    switchView('drill'); this.stop(); this.sel = null; this.renderPick?.();
    const e = { id: '_trap', fen: t.fen, color: stm(t.fen), answers: [m.uci], answerSans: [m.san], tol: true, src: 'trap', from: t.fileName, trap: t };
    this.nb = e; this.nbTries = 0; this.hl = 0; this.active = true; this.waiting = false; this.failed = false; this.line = null; this.view = null;
    $('#dr-from').style.display = 'none'; $('#dr-note').innerHTML = ''; $('#dr-pick').open = false;
    this.board.setOrientation(e.color); this.board.setArrows([]); this.board.setMarks([]);
    const ready = () => {
      if (this.nb !== e) return;
      this.board.set(e.fen, t.uci ? { from: t.uci.slice(0, 2), to: t.uci.slice(2, 4) } : null, false, true); this.ev?.(e.fen);
      if (t.prevFen && t.uci) Sound.forMove(t.prevFen, e.fen, { from: t.uci.slice(0, 2), to: t.uci.slice(2, 4) }); else Sound.play('move');
      $('#dr-status').innerHTML = `⚠ Trap of the day — find the punishment for ${e.color === 'w' ? 'White' : 'Black'}`;
      $('#dr-msg').innerHTML = `From <b>${esc(t.fileName)}</b>. Your opponent just played <b>${esc(t.san)}</b>. Make your move on the board — use Hint if you're stuck.`;
    };
    // first show the position before the mistake, then play the opponent's move so you see it happen
    if (t.prevFen) { this.board.set(t.prevFen, null, false, true); $('#dr-status').innerHTML = '⚠ Trap of the day — watch your opponent\'s move…'; $('#dr-msg').innerHTML = `From <b>${esc(t.fileName)}</b>.`; setTimeout(ready, 900); }
    else ready();
  },
  // after a solved trap: let the engine play the rest of the sequence on the board (up to 8 moves)
  async playOut(fen, t) {
    if (!fen) return; const token = (this._po = {}); let r;
    try { r = await ENG.eval.queue(fen, { depth: 16 }); } catch (e) { return; }
    const pv = (r?.lines?.[0]?.pv || []).slice(0, 8); if (!pv.length || this._po !== token || this.active) return;
    const sans = []; let f = fen;
    $('#dr-status').innerHTML += ' <span class="small muted">— playing out the line…</span>';
    for (const u of pv) {
      await new Promise(res => setTimeout(res, 850)); if (this._po !== token || this.active) return;
      const nx = tryMove(f, u); if (!nx) break; sans.push(nx.san);
      this.board.set(nx.fen, { from: u.slice(0, 2), to: u.slice(2, 4) }); Sound.forMove(f, nx.fen, { from: u.slice(0, 2), to: u.slice(2, 4) }); f = nx.fen; this.ev?.(f);
    }
    const st = $('#dr-status'); if (st) st.innerHTML = st.innerHTML.replace(/ <span class="small muted">— playing out the line…<\/span>/, '');
    $('#dr-msg').insertAdjacentHTML('beforeend', `<div class="small" style="margin-top:6px">The line continues: <b>${esc(sans.join(' '))}</b> — ${(() => { const L = r.lines?.[0] || r.line; if (!L) return ''; if (L.mate != null) return 'mate in ' + Math.abs(L.mate); const c = evalCp(L); return 'eval ' + (c > 0 ? '+' : '') + (c / 100).toFixed(1); })()}</div>`);
  },
  nbAnswer(e) { const u = e.answers[0]; return { uci: u, san: (e.answerSans && e.answerSans[0]) || tryMove(e.fen, u)?.san || u }; },
  // ♟ Endgame trainer: after a right move, keep going while there is only ONE move that keeps the result
  // (exact with the Lichess tablebase for 7 pieces or fewer, otherwise the engine: best clearly ahead of the 2nd best);
  // as soon as several moves work, the position is done. Up to 8 of your moves.
  async onlyMove(fen, color) {
    const T = await Practice.tb(fen);
    if (T?.moves?.length) {
      const rank = c => ({ loss: 3, 'maybe-loss': 3, 'syzygy-loss': 3, 'blessed-loss': 2, draw: 1, 'cursed-win': 1, 'maybe-win': 0, 'syzygy-win': 0, win: 0, unknown: -1 }[c] ?? -1);
      const best = rank(T.moves[0].category); if (best < 1) return null; // nothing to keep (already lost)
      const keep = T.moves.filter(x => rank(x.category) >= (best === 3 ? 3 : 1)); return keep.length === 1 ? keep[0].uci : null;
    }
    const r = await ENG.eval.queue(fen, { depth: 16, multipv: 2 }); if (!r?.lines?.[1]) return r?.lines?.length === 1 ? null : null;
    const s = color === 'w' ? 1 : -1, a = winPct(s * evalCp(r.lines[0])), b = winPct(s * evalCp(r.lines[1]));
    return a >= 40 && a - b >= 15 ? r.best : null;
  },
  async chainNext(e, fen) {
    const C = this.chain; if (!C || C.n >= 8) return false;
    const def = await Practice.egDefend(fen); if (!def || this.nb !== e) return false; // the defender's (natural, forcing) reply
    const r = tryMove(fen, def); if (!r || new Chess(r.fen).isGameOver()) return false;
    const only = await this.onlyMove(r.fen, e.color); if (!only || this.nb !== e) return false;
    await sleep(350); this.board.set(r.fen, { from: def.slice(0, 2), to: def.slice(2, 4) }, false, true); Sound.forMove?.(fen, r.fen, { from: def.slice(0, 2), to: def.slice(2, 4) });
    C.fen = r.fen; C.need = only; C.n++; this.waiting = false;
    $('#dr-status').innerHTML = `♟ Keep going — <b>only one move</b> keeps it here (${C.n + 1})`; $('#dr-msg').innerHTML = '';
    return true;
  },
  async chainMove(uci) {
    const C = this.chain, e = this.nb; const m = tryMove(C.fen, uci); if (!m || this.waiting) return;
    if (m.uci === C.need) {
      this.waiting = true; this.board.set(m.fen, { from: m.from, to: m.to }, false, true); Sound.play('ok');
      $('#dr-status').innerHTML = `<span class="big-ok">✓ ${esc(m.san)}</span> <span class="small muted">checking…</span>`;
      if (await this.chainNext(e, m.fen)) return;
      const n = C.n; this.chain = null; return this.nbDone(e, m, n);
    }
    Sound.play('bad'); C.bad = (C.bad || 0) + 1; this.nbTries++; this.nbWrong = uci; this.lookFen = C.fen;
    $('#dr-status').innerHTML = `<span class="big-bad">✗ ${esc(m.san)} isn't it</span>${C.bad >= 2 ? ` — the move was <b>${esc(tryMove(C.fen, C.need)?.san || C.need)}</b>` : ''}`;
    this.waiting = true; setTimeout(() => { this.board.set(C.fen, null, false, true); this.waiting = false; if (C.bad >= 2) { this.board.setArrows([{ from: C.need.slice(0, 2), to: C.need.slice(2, 4), color: 'g' }]); } }, 700);
  },
  async nbMove(uci) {
    if (this.chain) return this.chainMove(uci);
    const e = this.nb; const m = tryMove(e.fen, uci); if (!m || this.waiting) return;
    let ok = e.answers.includes(m.uci);
    if (!ok && e.tol) {
      this.waiting = true; $('#dr-msg').innerHTML = '<span class="spin"></span> checking…';
      const ev = async f => { const te = terminalEval(f); if (te) return evalCp(te); const r = await ENG.eval.queue(f, { depth: 14 }); return evalCp(r.lines[0]); };
      const best = tryMove(e.fen, e.answers[0]); const [a, b] = await Promise.all([ev(m.fen), ev(best.fen)]); this.waiting = false;
      const s = e.color === 'w' ? 1 : -1; ok = winPct(s * b) - winPct(s * a) < 5;
    }
    this.board.set(m.fen, { from: m.from, to: m.to }, false, true);
    if (ok && (this.sel === 'endgame' || (this.sel === 'notebook' && isEndgame(e.fen))) && !e.trap) {
      Sound.play('ok'); this.waiting = true; this.chain = { n: 0 }; this.lookFen = null;
      $('#dr-status').innerHTML = `<span class="big-ok">✓ ${esc(m.san)}</span> <span class="small muted">checking…</span>`;
      if (await this.chainNext(e, m.fen)) return;
      this.chain = null; return this.nbDone(e, m);
    }
    if (ok) return this.nbDone(e, m);
    this.nbBad(e, m, uci);
  },
  nbDone(e, m, chained = 0) {
    {
      Sound.play('ok'); this.board.setArrows([]);
      trackProgress(null, this.nbTries === 0);
      if (e.trap) {
        $('#dr-status').innerHTML = `<span class="big-ok">✓ ${esc(m.san)} — trap sprung!</span>`;
        $('#dr-msg').innerHTML = `${esc(e.trap.text)} <button class="small" id="dr-trap-file">Open ${esc(e.trap.fileName)}</button>`;
        const f = Store.data.files.find(x => x.name === e.trap.fileName); const b = $('#dr-trap-file');
        if (b) { if (f) b.onclick = () => { const hit = Object.values(f.tree.nodes).find(n => n.fen === e.fen); Rep.fileId = f.id; Rep.nodeId = hit ? hit.id : fileStart(f); switchView('rep'); Rep.renderAll(); }; else b.remove(); }
        this.nb = null; this.active = false; markPracticed();
        this.playOut(tryMove(e.fen, m.uci)?.fen, e.trap); return;
      }
      if (this.nbTries === 0) {
        // right the first time: endgame trainer / notebook → done for good; Left my prep → comes back once after 3 weeks, then done
        if (this.sel === 'prep' && !e.recheck) { e.recheck = true; e.box = (e.box || 0) + 1; e.due = Date.now() + 21 * DAY; } else e.mastered = true;
        this.stats.ok++;
      }
      else { e.box = 0; e.due = Date.now() + 10 * 60e3; }
      Store.saveSoon(); markPracticed();
      $('#dr-status').innerHTML = `<span class="big-ok">✓ ${esc(m.san)}${chained ? ` — sequence done (${chained + 1} moves)` : e.answers.includes(m.uci) ? '' : ' — close enough to the best move'}</span>`;
      $('#dr-msg').innerHTML = e.mastered ? '🎓 Done — removed from your list for good.' : (this.nbTries ? 'Got it — this one comes back soon.' : 'Nice — it comes back once in 3 weeks to make sure it stuck.');
      if (this.sel === 'endgame' || (this.sel === 'notebook' && isEndgame(e.fen))) {
        // endgames: stay on the position — next one when you're ready, or play it out against Stockfish
        this.waiting = true;
        $('#dr-msg').insertAdjacentHTML('beforeend', ` <div class="row" style="margin-top:6px"><button class="small primary" id="dr-egnext">Next ▸</button><button class="small" id="dr-egplay">▶ Play it out vs Stockfish</button></div>`);
        $('#dr-egnext').onclick = () => { this.waiting = false; if (this.active) this.nextNb(); };
        $('#dr-egplay').onclick = () => { const t = newTree(e.fen); Play.setupFrom([t.nodes.root], e.color); Play.preset.label = `Endgame from your game${e.from ? ' vs ' + e.from : ''}`; switchView('play'); };
      } else { this.waiting = true; setTimeout(() => { this.waiting = false; if (this.active) this.nextNb(); }, 1300); }
    }
  },
  nbBad(e, m, uci) {
    {
      Sound.play('bad'); this.nbTries++; this.stats.bad += this.nbTries === 1 ? 1 : 0; this.nbWrong = uci; this.lookFen = null;
      $('#dr-status').innerHTML = `<span class="big-bad">✗ ${esc(m.san)} isn't it</span>`;
      this.waiting = true;
      setTimeout(() => { this.board.set(e.fen, null, false, true); this.waiting = false; this.hl = Math.min(2, this.hl + 1); this.showHintLevel(); }, 700);
    }
  },
  // two-step hints: 1st = highlight the piece, 2nd = show the move
  showHintLevel() {
    if (this.nb) {
      const a = this.chain?.need ? { uci: this.chain.need, san: tryMove(this.chain.fen, this.chain.need)?.san || this.chain.need } : this.nbAnswer(this.nb);
      if (this.hl >= 2) { this.board.setMarks([]); this.board.setArrows([{ from: a.uci.slice(0, 2), to: a.uci.slice(2, 4), color: 'b' }]); $('#dr-msg').innerHTML = `The move is <b>${esc(a.san)}</b> — play it to continue.`; }
      else if (this.hl === 1) { this.board.setArrows([]); this.board.setMarks([a.uci.slice(0, 2)]); $('#dr-msg').innerHTML = `Hint: move your <b>${pieceOf(a.san)}</b> (highlighted).`; }
      return;
    }
    if (!this.line || !this.line[this.pos + 1]) return;
    const exp = this.f.tree.nodes[this.line[this.pos + 1]];
    if (this.hl >= 2) { this.board.setMarks([]); this.board.setArrows([{ from: exp.uci.slice(0, 2), to: exp.uci.slice(2, 4), color: 'b' }]); }
    else if (this.hl === 1) { this.board.setArrows([]); this.board.setMarks([exp.uci.slice(0, 2)]); }
  },
  // Stockfish's verdict on a move that isn't in your file
  async judge(n, m, exp, reveal = true) {
    const f = this.f; const s = f.color === 'w' ? 1 : -1;
    const evalOf = async fen => { const te = terminalEval(fen); if (te) return { line: te, best: null }; const r = await ENG.eval.queue(fen, { depth: 16 }); return { line: r.lines[0], best: r.best }; };
    const [a, b] = await Promise.all([evalOf(m.fen), evalOf(exp.fen)]);
    const wa = winPct(s * evalCp(a.line)), wb = winPct(s * evalCp(b.line)); const drop = wb - wa;
    const vs = `${fmtScore(a.line)} after ${esc(m.san)} vs ${fmtScore(b.line)} after ${reveal ? esc(exp.san) : 'your prep move'}`;
    const prep = reveal ? `Your file plays <b>${esc(exp.san)}</b>.` : `Hint: it's a <b>${pieceOf(exp.san)}</b> move (highlighted) — try again.`;
    if (drop < 4) return { html: `<b style="color:var(--good)">${esc(m.san)} is fine too</b> (${vs}) — it's just not your prep. ${prep} <button class="small" id="dr-addalt">➕ Add ${esc(m.san)} to my file</button>` };
    if (drop < 10) return { html: `<b style="color:var(--ok)">${esc(m.san)} is playable but a little worse</b> (${vs}). ${prep} <button class="small" id="dr-addalt">➕ Add ${esc(m.san)} anyway</button>` };
    const cls = drop >= 30 ? 'blunder' : drop >= 20 ? 'mistake' : 'inaccuracy';
    const ref = a.best ? tryMove(m.fen, a.best)?.san : null;
    const why = a.line?.pv?.length ? `Your opponent answers <b>${esc(ref || '?')}</b>: ${esc(pvToSan(m.fen, a.line.pv, 6))}` : '';
    return { refute: a.best, html: `<b style="color:var(--${cls === 'blunder' ? 'blun' : cls === 'mistake' ? 'mist' : 'inacc'})">${esc(m.san)} is ${cls === 'inaccuracy' ? 'an' : 'a'} ${cls}</b> (${vs}). ${why}${why ? ' (red arrow).' : ''} ${prep}` };
  },
  _grade(node, ok) {
    setTimeout(() => trackProgress(this.f, ok), 0);
    const s = node.srs || { box: 0, due: 0, lapses: 0 };
    if (ok) { s.box = Math.min(6, s.box + 1); s.due = Date.now() + BOX_INT[s.box] * DAY; s.streak = (s.streak ?? 0) + 1; s.last = true; this.stats.ok++; $('#dr-msg').textContent = ''; }
    else { s.box = 0; s.due = Date.now(); s.lapses = (s.lapses || 0) + 1; s.streak = 0; s.last = false; }
    node.srs = s; Store.saveSoon();
  },
};

// ===================================================================
// Play vs AI
// ===================================================================
const LEVELS = [
  { elo: 600, name: '≈600', skill: 0, depth: 1, rand: 0.30 },
  { elo: 900, name: '≈900', skill: 0, depth: 1, rand: 0.14 },
  { elo: 1200, name: '≈1200', skill: 0, depth: 2, rand: 0.05 },
  { elo: 1500, name: '1500', uciElo: 1500, movetime: 700 },
  { elo: 1800, name: '1800', uciElo: 1800, movetime: 700 },
  { elo: 2100, name: '2100', uciElo: 2100, movetime: 800 },
  { elo: 2400, name: '2400', uciElo: 2400, movetime: 900 },
  { elo: 2700, name: '2700', uciElo: 2700, movetime: 1000 },
  { elo: 3000, name: '3000', uciElo: 3000, movetime: 1200 },
  { elo: 3500, name: 'Max (full Stockfish 18)', skill: 20, depth: 24, movetime: 3000 },
];
const Play = {
  g: null, pending: null, used: new Map(),
  init() {
    const v = $('#v-play');
    v.innerHTML = boardBlock('play') + `<div class="side" id="pl-side">
      <div class="card" id="pl-setup"><h3>New game vs Stockfish</h3>
        <label class="small muted">Start from</label>
        <div class="row"><select id="pl-from" style="flex:1"></select></div>
        <div class="row" style="margin-top:8px">
          <span class="small muted">I play</span><select id="pl-color"><option value="w">White</option><option value="b">Black</option><option value="r">Random</option></select>
          <span class="small muted">Strength (Elo)</span><select id="pl-level">${LEVELS.map((l, i) => `<option value="${i}" ${i === 4 ? 'selected' : ''}>${l.name}</option>`).join('')}</select>
        </div>
        <div class="row" style="margin-top:8px"><span class="small muted">⏱ Clock</span><select id="pl-tc"><option value="">No clock</option><option value="60+0">1 min</option><option value="180+0">3 min</option><option value="180+2">3 | 2</option><option value="300+0">5 min</option><option value="600+0">10 min</option><option value="900+10">15 | 10</option><option value="1800+0">30 min</option></select>
        </div><div class="row" style="margin-top:8px"><label class="small"><input type="checkbox" id="pl-prep" checked> AI follows my repertoire as long as it can</label><label class="small"><input type="checkbox" id="pl-fb" checked> Feedback on every move</label><label class="small"><input type="checkbox" id="pl-rep" checked> Tell me when I leave my repertoire</label><label class="small"><input type="checkbox" id="pl-ev"> Show eval bar</label></div>
        <div class="small muted" style="margin-top:6px">1500–3000 use Stockfish's own Elo limiter; 600–1200 are approximations (very shallow search plus occasional random moves).</div>
        <div class="row" style="margin-top:10px"><button class="primary" id="pl-go">▶ Start game</button></div>
      </div>
      <div class="card" id="pl-game" style="display:none">
        <h3>Game <span class="sp"></span><span class="small muted" id="pl-info"></span></h3>
        <div id="pl-clocks"></div>
        <div class="status" id="pl-status"></div>
        <div id="pl-fbbox" style="margin-top:8px"></div>
        <div class="row" style="margin-top:10px"><button id="pl-undo">↶ Take back</button><button id="pl-hint">💡 Best move</button><button id="pl-ana">📊 Game Review</button><button id="pl-copy" title="Copy this game as PGN">📋 Copy PGN</button><button id="pl-new">New game</button></div>
      </div>
      <div class="card" id="pl-movesc" style="display:none"><h3>Moves</h3><div class="mlist" id="pl-moves"></div></div>
    </div>`;
    this.board = new Board($('#play-board'), {
      onMove: u => this.onUser(u), movable: () => this.g && !this.g.over && stm(this.fen()) === this.g.my && !this.g.thinking,
      // premove: while Stockfish is thinking you can queue your next move
      premoveColor: () => this.g && !this.g.over && (stm(this.fen()) !== this.g.my || this.g.thinking) ? this.g.my : null,
      onPremove: u => { if (!this.g) return; this.g.pre = u; if (!u) { this.board.premove = null; this.board.render(); } }
    });
    $('#play-nav').innerHTML = `<button data-a="flip">⇅ Flip</button>`;
    $('#play-nav').onclick = () => this.board.flip();
    $('#pl-go').onclick = () => this.start();
    $('#pl-new').onclick = () => { this.g = null; this.board.premove = null; ENG._play?.stop(); this.showSetup(); };
    $('#pl-undo').onclick = () => this.undo();
    $('#pl-hint').onclick = () => this.hint();
    $('#pl-ana').onclick = () => this.gameReview();
    $('#pl-copy').onclick = () => { const g = this.g; if (!g || !g.moves.length) return; const opp = 'Stockfish ' + (g.lv.elo >= 3500 ? 'Max' : g.lv.name); const t = newTree(g.startFen); let id = 'root'; for (const m of g.moves) { const k = addChild(t, id, m.uci); if (!k) break; id = k.id ?? k; } copyText(treeToPgn(t, { Event: 'Opening Lab vs AI', White: g.my === 'w' ? 'You' : opp, Black: g.my === 'b' ? 'You' : opp, Result: g.result || '*' })); };
    $('#pl-ev').onchange = e => { $('#play-eval').classList.toggle('hide', !e.target.checked); };
    $('#play-eval').classList.add('hide');
    this.preset = null;
    this.board.set(START);
  },
  gameReview() {
    const g = this.g; if (!g || !g.moves.length) return;
    const opp = 'Stockfish ' + (g.lv.elo >= 3500 ? 'Max' : g.lv.name);
    Ana.loadMoves(g.startFen, g.moves.map(m => m.uci), { White: g.my === 'w' ? 'You' : opp, Black: g.my === 'b' ? 'You' : opp, Result: g.result || '*' }, g.my);
    switchView('ana'); Ana.review({ auto: true, depth: 18 });
  },
  clockMove(color) { const c = this.g?.clock; if (!c || this.g.over) return; const now = performance.now(); if (c.started) { c[color] -= now - c.last; c[color] += c.inc; } c.started = true; c.last = now; },
  clockLeft(color) { const c = this.g.clock; if (!c) return null; let v = c[color]; if (c.started && !this.g.over && stm(this.fen()) === color) v -= performance.now() - c.last; return v; },
  renderClocks() {
    const g = this.g; const el = $('#pl-clocks'); if (!g || !g.clock) { if (el) el.innerHTML = ''; return; }
    const f = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return ms < 10000 ? (ms / 1000).toFixed(1) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const side = stm(this.fen()); const opp = g.my === 'w' ? 'b' : 'w';
    el.innerHTML = [[opp, 'Stockfish'], [g.my, 'You']].map(([c, nm]) => { const v = this.clockLeft(c); return `<div class="clk ${c} ${side === c && !g.over ? 'run' : ''} ${v < 20000 ? 'low' : ''}"><span>${nm}</span><b>${f(v)}</b></div>`; }).join('');
    if (!g.over) for (const c of ['w', 'b']) if (this.clockLeft(c) <= 0) {
      g.over = true; g.result = c === 'w' ? '0-1' : '1-0'; ENG._play?.stop();
      $('#pl-status').innerHTML = `🏁 ${c === g.my ? 'You lost on time' : '<span class="big-ok">Stockfish lost on time — you win!</span>'} <button class="small primary" onclick="window.__OL.Play.gameReview()">📊 Game Review</button>`; Sound.play('end');
    }
  },
  fen() { return this.g ? (this.g.moves.length ? this.g.moves[this.g.moves.length - 1].fen : this.g.startFen) : START; },
  setupFrom(path, color) { this.preset = { path: path.map(n => ({ uci: n.uci, fen: n.fen, san: n.san })).filter(n => n.uci), fen: path[0].fen, color, label: 'Position from Repertoire/Analyze: ' + (path.length > 1 ? path.slice(1).map((n, i) => n.san).join(' ') : 'start') }; this.g = null; this.showSetup(); },
  showSetup() {
    $('#pl-setup').style.display = ''; $('#pl-game').style.display = 'none'; $('#pl-movesc').style.display = 'none';
    const sel = $('#pl-from'); let opts = '';
    if (this.preset) opts += `<option value="preset" selected>${esc(this.preset.label.slice(0, 90))}</option>`;
    const F = Store.data.files;
    if (F.some(f => f.color === 'w')) opts += `<option value="all:w">Random line from any of my White files</option>`;
    if (F.some(f => f.color === 'b')) opts += `<option value="all:b">Random line from any of my Black files</option>`;
    for (const f of F) opts += `<option value="file:${f.id}">Random line from: ${esc(f.name)} (${f.color === 'w' ? 'White' : 'Black'})</option>`;
    opts += `<option value="start">Normal starting position (AI uses all my files)</option>`;
    sel.innerHTML = opts;
    if (this.preset) { $('#pl-color').value = this.preset.color || 'w'; this.board.set(this.preset.path.length ? this.preset.path.at(-1).fen : this.preset.fen); this.board.setOrientation(this.preset.color || 'w'); }
    else this.board.set(START);
  },
  onShow() { if (!this.g) this.showSetup(); },
  onHide() { },
  start() {
    engines();
    const from = $('#pl-from').value; let my = $('#pl-color').value; if (my === 'r') my = Math.random() < .5 ? 'w' : 'b';
    let startFen = START, pre = [];
    if (from === 'preset' && this.preset) { startFen = this.preset.fen; pre = this.preset.path; }
    let prepFiles = null;
    if (from.startsWith('file:')) { const f = Store.data.files.find(x => x.id === from.slice(5)); if (f) { prepFiles = [f.id]; my = f.color; startFen = f.tree.nodes.root.fen; } }
    else if (from.startsWith('all:')) { my = from.slice(4); prepFiles = Store.data.files.filter(f => f.color === my).map(f => f.id); }
    const lv = LEVELS[+$('#pl-level').value];
    this.g = { startFen, my, lv, moves: pre.map(p => ({ ...p, by: 'book' })), over: false, fb: $('#pl-fb').checked, rep: $('#pl-rep').checked, prep: $('#pl-prep').checked || !!prepFiles, prepFiles, inPrep: false, thinking: false, evals: {} };
    $('#pl-setup').style.display = 'none'; $('#pl-game').style.display = ''; $('#pl-movesc').style.display = '';
    $('#pl-info').textContent = `You: ${my === 'w' ? 'White' : 'Black'} · Stockfish ${lv.elo >= 3500 ? 'Max' : lv.name + ' Elo'}`;
    this.board.setOrientation(my); $('#pl-fbbox').innerHTML = '';
    const tc = $('#pl-tc').value; if (tc) { const [b, i] = tc.split('+').map(Number); this.g.clock = { w: b * 1000, b: b * 1000, inc: i * 1000, started: false, last: 0 }; }
    clearInterval(this._clk); this._clk = setInterval(() => { if (this.g && this.g.clock && Cur === 'play') this.renderClocks(); }, 100);
    this.renderClocks(); this.sync(); this.turn();
  },
  sync() {
    const g = this.g; const fen = this.fen(); const last = g.moves.at(-1);
    this.board.set(fen, last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null);
    // moves list
    let h = ''; let f0 = g.startFen; let num = fullmove(f0); let side = stm(f0);
    const cells = [];
    if (side === 'b') cells.push(null);
    g.moves.forEach(m => cells.push(m));
    for (let i = 0; i < cells.length; i += 2) {
      h += `<span class="n">${num + i / 2}.</span>`;
      for (const m of [cells[i], cells[i + 1]]) {
        if (!m) { h += '<span class="m"></span>'; continue; }
        const tag = m.cls && (CLS[m.cls].sym || m.cls === 'best') ? ` <span class="tag ${m.cls}">${CLS[m.cls].sym || '★'}</span>` : '';
        h += `<span class="m ${m.cls || ''} ${m.by === 'book' || m.by === 'prep' || m.book ? 'book' : ''}" title="${m.by === 'prep' ? 'AI move from your file' : ''}">${esc(m.san)}${tag}</span>`;
      }
    }
    $('#pl-moves').innerHTML = h; $('#pl-moves').scrollTop = 1e6;
    const st = gameStatus(fen);
    if (st.over) { g.over = true; g.result = st.winner ? (st.winner === 'w' ? '1-0' : '0-1') : '1/2-1/2'; $('#pl-status').innerHTML = `🏁 ${st.text}` + (st.winner ? (st.winner === g.my ? ' — <span class="big-ok">you won!</span>' : ' — Stockfish wins') : '') + ` <button class="small primary" onclick="window.__OL.Play.gameReview()">📊 Game Review</button>`; }
    else if (g.over) return;
    else $('#pl-status').textContent = stm(fen) === g.my ? 'Your move' : 'Stockfish is thinking…';
  },
  async evalOf(fen) {
    const g = this.g; if (g.evals[fen]) return g.evals[fen];
    const term = terminalEval(fen); if (term) return (g.evals[fen] = { best: null, line: term });
    const p = ENG.eval.queue(fen, { depth: evalDepth() }).then(r => ({ best: r.best, line: r.lines[0] }));
    g.evals[fen] = p; const v = await p; g.evals[fen] = v; return v;
  },
  async turn() {
    const g = this.g; if (!g || g.over) return; const fen = this.fen();
    if (stm(fen) === g.my) {
      if (g.fb || $('#pl-ev').checked) this.evalOf(fen).then(e => { if (this.g === g && $('#pl-ev').checked) setEvalBar($('#play-eval'), e.line, g.my); });
      this.repHint(fen);
      return;
    }
    g.thinking = true; this.sync();
    const t0 = performance.now();
    let uci = null, how = 'ai';
    // 1) stay inside the player's prep for as long as possible
    if (g.prep) {
      const ch = prepChoices(fen, g.my, g.prepFiles);
      if (ch.length) {
        // every line in your file equally likely (weight = number of lines behind each reply),
        // and replies the AI chose recently in this session are less likely to repeat
        const w = ch.map(c => c.lines / (1 + (Play.used.get(c.key) || 0)));
        let x = Math.random() * w.reduce((a, b) => a + b, 0); let pick = ch[ch.length - 1];
        for (let i = 0; i < ch.length; i++) { x -= w[i]; if (x <= 0) { pick = ch[i]; break; } }
        Play.used.set(pick.key, (Play.used.get(pick.key) || 0) + 1);
        uci = pick.uci; how = 'prep'; g.inPrep = true;
      } else if (g.inPrep) {
        g.inPrep = false;
        this.addFb('info', '📖 End of your prep', `Your files have no more moves for this position — Stockfish (${esc(g.lv.name)}) takes over from here.`);
      }
    }
    // 2) otherwise Stockfish at the chosen strength
    if (!uci) {
      const lv = g.lv;
      if (lv.rand && Math.random() < lv.rand) {
        const legal = new Chess(fen).moves({ verbose: true }); const m = legal[Math.floor(Math.random() * legal.length)]; uci = m.from + m.to + (m.promotion || '');
      } else {
        const cap = g.clock ? Math.max(80, this.clockLeft(stm(fen)) / 35) : null;
        const mt = cap ? Math.min(lv.movetime || cap, cap) : lv.movetime;
        const r = await ENG.play.analyze(fen, lv.uciElo ? { elo: lv.uciElo, movetime: mt } : { skill: lv.skill, depth: lv.depth, movetime: mt });
        if (this.g !== g || this.fen() !== fen) return;
        if (!r || !r.best) { g.thinking = false; return; }
        uci = r.best;
      }
    }
    await sleep(Math.max(0, (how === 'prep' ? 350 : 450) - (performance.now() - t0)));
    if (this.g !== g || this.fen() !== fen) return;
    g.thinking = false;
    if (g.over) return;
    const m = tryMove(fen, uci); this.clockMove(stm(fen)); g.moves.push({ san: m.san, uci: m.uci, fen: m.fen, by: how === 'prep' ? 'prep' : 'ai' });
    // play a queued premove if it's legal now
    if (g.pre) { const pu = g.pre; g.pre = null; this.board.premove = null; if (tryMove(m.fen, pu)) setTimeout(() => this.onUser(pu), 40); }
    this.sync(); this.turn();
  },
  repHint(fen) { /* placeholder for future: show nothing before move to avoid spoilers */ },
  addFb(cls, title, body) {
    const box = $('#pl-fbbox'); const d = document.createElement('div'); d.className = 'fb ' + cls; d.style.marginTop = '6px';
    d.innerHTML = `<div class="t">${title}</div><div class="small">${body}</div>`; box.prepend(d);
    while (box.children.length > 3) box.lastChild.remove();
  },
  async onUser(uci) {
    const g = this.g; if (!g || g.over || g.thinking) return; const fen = this.fen(); if (stm(fen) !== g.my) return; const m = tryMove(fen, uci); if (!m) return;
    const mv = { san: m.san, uci: m.uci, fen: m.fen, by: 'me' }; this.clockMove(g.my); g.moves.push(mv);
    this.sync();
    // repertoire check
    let repMsg = null;
    if (g.rep) {
      const rb = repMovesAt(fen, g.my);
      if (rb.inBook && rb.moves.length) {
        const hit = rb.moves.find(x => x.uci === m.uci);
        if (hit) { mv.by = 'me'; mv.book = true; repMsg = ['info', `📖 ${m.san} — in your repertoire (${esc(hit.file.name)})`, hit.node.note ? esc(hit.node.note) : '']; }
        else repMsg = ['mistake', `📖 You left your repertoire with ${m.san}`, `Your file "${esc(rb.moves[0].file.name)}" plays <b>${rb.moves.map(x => esc(x.san)).join(' / ')}</b> here.` + (rb.moves[0].node.note ? `<div class="note-view">${esc(rb.moves[0].node.note)}</div>` : '')];
      }
    }
    if (repMsg) this.addFb(...repMsg);
    const play = this.turn();
    if (g.fb) {
      const [b, a] = await Promise.all([this.evalOf(fen), this.evalOf(m.fen)]);
      if (this.g !== g) return;
      const c = classify(evalCp(b.line), evalCp(a.line), g.my, m.uci, b.best);
      mv.cls = c.cls; this.sync();
      const bestSan = b.best ? tryMove(fen, b.best)?.san : null;
      let body = `Eval after your move: <b>${fmtScore(a.line)}</b>` + (c.cls !== 'best' && bestSan ? ` · Best was <b>${esc(bestSan)}</b> (${fmtScore(b.line)})` : '');
      if (c.cls !== 'best' && b.line?.pv?.length) body += `<div class="muted" style="margin-top:3px">Engine line: ${esc(pvToSan(fen, b.line.pv, 8))}</div>`;
      if (a.line?.pv?.length && ['mistake', 'blunder'].includes(c.cls)) body += `<div class="muted">Threat / refutation: ${esc(pvToSan(m.fen, a.line.pv, 6))}</div>`;
      this.addFb(c.cls, `${m.san} — ${CLS[c.cls].label}`, body);
      if ($('#pl-ev').checked) setEvalBar($('#play-eval'), a.line, g.my);
    }
    await play;
  },
  undo() {
    const g = this.g; if (!g || g.thinking) return;
    ENG._play?.stop(); g.pre = null; this.board.premove = null;
    // pop back to my previous turn
    let popped = 0;
    while (g.moves.length && g.moves.at(-1).by !== 'book') { const m = g.moves.pop(); popped++; if (m.by === 'me') break; }
    g.inPrep = !!repMovesAt(this.fen(), g.my).moves.length || g.inPrep;
    if (!popped) return;
    g.over = false; this.sync(); this.turn();
  },
  async hint() {
    const g = this.g; if (!g || g.over) return; const fen = this.fen(); if (stm(fen) !== g.my) return;
    const e = await this.evalOf(fen); if (!e.best) return;
    this.board.setArrows([{ from: e.best.slice(0, 2), to: e.best.slice(2, 4), color: 'g' }]);
  },
};

function leafCount(tree, id, memo = new Map()) { if (memo.has(id)) return memo.get(id); const n = tree.nodes[id]; const v = n.children.length ? n.children.reduce((a, c) => a + leafCount(tree, c, memo), 0) : 1; memo.set(id, v); return v; }
// replies your files have prepared for the opponent at this position (restricted to some files if given)
function prepChoices(fen, myColor, fileIds) {
  const hits = (repIndex().get(fenKey(fen)) || []).filter(h => h.file.color === myColor && (!fileIds || fileIds.includes(h.file.id)));
  const by = new Map();
  for (const h of hits) for (const c of h.node.children) {
    const n = h.file.tree.nodes[c]; const k = n.uci;
    const e = by.get(k) || { uci: n.uci, san: n.san, lines: 0, key: h.file.id + ':' + n.id };
    e.lines += leafCount(h.file.tree, c); by.set(k, e);
  }
  return [...by.values()];
}

// ===================================================================
// Analyze (free analysis, game review)
// ===================================================================
const Ana = {
  tree: newTree(), nodeId: 'root', headers: null, myColor: null, ann: {}, report: null, reviewing: false, savedGameId: null,
  init() {
    const v = $('#v-ana');
    v.innerHTML = boardBlock('ana', { caps: true }) + `<div class="side" id="an-side">
      <div class="card" id="an-main"><h3>Analysis board <span class="sp"></span><button class="small arrtog" id="an-arr-eng" title="Show / hide the engine's best-move arrow">🟢 Engine arrow</button><button class="small arrtog" id="an-arr-rep" title="Show / hide your repertoire's move arrow">🔵 Repertoire arrow</button><button class="small" id="an-load">Load PGN / FEN</button><button class="small" id="an-clear">Clear</button></h3>
        <div id="an-head" class="small muted" style="margin-bottom:6px"></div>
        <div id="an-open" class="an-open"></div><div id="an-prepbar" style="margin-bottom:8px"></div>
        <div id="an-coach" style="display:none;margin-bottom:8px"></div>
        <div class="tree" id="an-tree"></div>
        <div class="row" style="margin-top:8px"><button class="small primary" id="an-review">📊 Game Review</button><button class="small" id="an-prep">📖 Compare with my repertoire</button>
          <span style="flex:1"></span><button class="small" id="an-main-btn" title="Make the current move the main line">↑ Main line</button><button class="small danger" id="an-del" title="Delete this move and everything after it (Delete key)">✕ Delete move</button><button class="small" id="an-save">+ Save line to a file</button><button class="small" id="an-play">⚔ Play from here</button><button class="small" id="an-copy" title="Copy this game as PGN (side lines included)">📋 Copy PGN</button></div>
      </div>
      <div class="card" id="an-repcard" data-pnl="report" style="display:none"><h3>📋 Report</h3><div id="an-report"></div></div>
      <div class="card" id="an-eng"></div>
      <div class="card" id="an-ex"></div>
    </div>`;
    this.board = new Board($('#ana-board'), { onMove: u => { if (this.practice) { this.practiceMove(u); return; } this.addMove(u); } });
    $('#ana-nav').innerHTML = `<button data-a="start">⏮</button><button data-a="back">◀</button><button data-a="fwd">▶</button><button data-a="end">⏭</button><button data-a="flip">⇅</button>`;
    $('#ana-nav').onclick = e => { const a = e.target.closest('button')?.dataset.a; if (a) this.nav(a); };
    $('#an-load').onclick = () => this.loadDialog();
    $('#an-del').onclick = () => this.deleteMove(); $('#an-main-btn').onclick = () => this.promoteMove();
    // report card only shows when there is a report; side panels collapsible/movable; height held while stepping
    new MutationObserver(() => { $('#an-repcard').style.display = $('#an-report').innerHTML.trim() ? '' : 'none'; }).observe($('#an-report'), { childList: true, subtree: true, characterData: true });
    panelize($('#an-side'), 'ana'); watchHeight($('#an-side'));
    // arrow switches (remembered): engine best-move arrow / your repertoire's arrow
    const arrUi = () => { $('#an-arr-eng').classList.toggle('off', Store.S.arrowEngine === false); $('#an-arr-rep').classList.toggle('off', Store.S.arrowRep === false); };
    $('#an-arr-eng').onclick = () => { Store.S.arrowEngine = Store.S.arrowEngine === false; Store.save(); arrUi(); if (Store.S.arrowEngine === false) this.board.setArrows((this.board.arrows || []).filter(a => a.color !== 'g')); this.refresh(); };
    $('#an-arr-rep').onclick = () => { Store.S.arrowRep = Store.S.arrowRep === false; Store.save(); arrUi(); this.refresh(); };
    arrUi();
    $('#an-clear').onclick = () => { this.tree = newTree(); this.nodeId = 'root'; this.headers = null; this.myColor = null; this.openName = null; this.ann = {}; this.rev = null; this.savedGameId = null; this.practice = null; this.prepInfo = null; this.prepBanner(); $('#an-report').innerHTML = ''; this.refresh(); };
    $('#an-review').onclick = () => this.review();
    $('#an-copy').onclick = () => { const H = { ...(this.headers || {}) }; delete H.CurrentPosition; copyText(treeToPgn(this.tree, H)); };
    $('#an-prep').onclick = () => this.prep();
    $('#an-save').onclick = () => this.saveLine();
    $('#an-play').onclick = () => { Play.setupFrom(pathTo(this.tree, this.nodeId), this.myColor || stm(this.tree.nodes[this.nodeId].fen)); switchView('play'); };
    this.engine = new EnginePanel($('#an-eng'), { onPick: u => this.addMove(u), evalEl: $('#ana-eval'), board: this.board });
    this.engine.noArrow = () => Store.S.arrowEngine === false || !!this.practice || (this.prepInfo?.status === 'dev' && (this.nodeId === this.prepInfo.devId || this.nodeId === this.prepInfo.beforeId)) || !!(this.rev && this.rev.info.get(this.nodeId) && !['best', 'book'].includes(this.rev.info.get(this.nodeId).cls));
    this.explorer = new ExplorerPanel($('#an-ex'), { onPick: s => this.addMove(s) });
  },
  nav(a) {
    const t = this.tree;
    if (a === 'flip') { this.board.flip(); if (this.prepInfo && !this.myColor) { this.computePrep(); this.prepBanner(); } this.refresh(); return; }
    if (a === 'start') this.nodeId = 'root';
    if (a === 'back' && t.nodes[this.nodeId].parent) this.nodeId = t.nodes[this.nodeId].parent;
    if (a === 'fwd') { const c = mainChild(t, this.nodeId); if (c) this.nodeId = c; }
    if (a === 'end') this.nodeId = mainEnd(t, this.nodeId);
    this.refresh();
  },
  refresh() {
    holdHeight();
    if (this.practice) { this.practice = null; }
    const t = this.tree; const n = t.nodes[this.nodeId];
    this.board.set(n.fen, n.uci ? { from: n.uci.slice(0, 2), to: n.uci.slice(2, 4) } : null);
    renderCaps('ana', n.fen, this.board.orientation);
    this.repArrow(n); this.panels();
    renderTree(t, this.nodeId, $('#an-tree'), { onClick: id => { this.nodeId = id; this.refresh(); }, ann: this.ann, rows: true });
    if (this.headers) { const H = this.headers; $('#an-head').innerHTML = `${esc(H.White || '?')}${H.WhiteElo ? ' (' + esc(H.WhiteElo) + ')' : ''} vs ${esc(H.Black || '?')}${H.BlackElo ? ' (' + esc(H.BlackElo) + ')' : ''}${H.Result && H.Result !== '*' ? ' · ' + esc(H.Result) : ''}${H.Date && !H.Date.includes('?') ? ' · ' + esc(H.Date) : ''}${H.Link ? ` · <a href="${esc(H.Link)}" target="_blank" rel="noopener">open game ↗</a>` : ''}`; }
    else $('#an-head').textContent = '';
    // name the opening automatically: from the game (Chess.com), the weak spot it came from, and your files that reach this position
    { const H = this.headers || {}; let gname = this.openName || (H.ECOUrl ? openingName(H.ECOUrl, '') : '');
      // Dec 24: otherwise the standard name from the bundled opening list (deepest named position on the way here)
      if (!gname) { try { const M = ecoMap(); let e = null; for (const nd of pathTo(t, this.nodeId)) { const x = M.get(fenKey(nd.fen)); if (x) e = x; } if (e) gname = e.f + (e.v ? ': ' + e.v : ''); } catch (x) { } }
      const fl = filesAt(n.fen, this.side()); const anyFl = fl.length ? fl : filesAt(n.fen, null);
      $('#an-open').innerHTML = (gname ? `<span class="small muted">Opening</span> <b>${esc(gname)}</b>` : '') + (fl.length ? `${gname ? ' · ' : ''}<span class="small muted">In your files</span> <b>${esc(fl.join(', '))}</b>` : (anyFl.length ? `${gname ? ' · ' : ''}<span class="small muted">In your ${this.side() === 'w' ? 'Black' : 'White'} files</span> ${esc(anyFl.join(', '))}` : ''));
      $('#an-open').title = $('#an-open').textContent; if (!$('#an-open').innerHTML) $('#an-open').innerHTML = '<span class="small muted">Opening —</span>'; }
    if (this.engine && Cur === 'ana' && !this.practice) this.engine.show(n.fen);
    const myc = this.myColor;
    const rb = repMovesAt(n.fen, this.side());
    if (this.explorer && Cur === 'ana') {
      // only your own side's moves get the green ✓; opponent replies your files cover get a 📖
      const names = new Map(); for (const h of rb.hits) for (const c of h.node.children) { const k = h.file.tree.nodes[c].san; if (!names.has(k)) names.set(k, []); if (!names.get(k).includes(h.file.name)) names.get(k).push(h.file.name); }
      const mineTurn = stm(n.fen) === this.side();
      this.explorer.show(n.fen, new Set(names.keys()), mineTurn ? { mine: names } : { prep: names });
    }
    this.coachCard(); this.drawGraph();
    // mark where the game left your prep in the move list, and show your file's move as a blue arrow
    const P = this.prepInfo;
    if (P?.devId) { const sp = $(`#an-tree .mv[data-id="${P.devId}"]`); if (sp) { sp.classList.add(P.status === 'dev' ? 'leftprep' : 'oppleft'); sp.title = P.status === 'dev' ? `You left your prep here — your file plays ${P.expected.join(' / ')}` : 'Your opponent left your prep here'; } }
    if (P?.beforeId && P.status !== 'full') { const sp = $(`#an-tree .mv[data-id="${P.beforeId}"]`); if (sp) sp.classList.add('bookend'); }
    this.prepArrow();
  },
  loadMoves(startFen, ucis, headers, myColor) {
    this.lookBack = false; document.getElementById('an-backbar')?.remove();
    this.tree = newTree(startFen); let id = 'root';
    for (const u of ucis) { const nid = addChild(this.tree, id, u); if (!nid) break; id = nid; }
    this.headers = headers; this.myColor = myColor; this.openName = null; this.ann = {}; this.rev = null; this.savedGameId = null; this.practice = null; this.nodeId = 'root'; $('#an-report') && ($('#an-report').innerHTML = '');
    this.computePrep(); this.prepBanner();
    if (myColor) this.board.setOrientation(myColor);
    if (Cur === 'ana') this.refresh();
  },
  loadPath(path) { this.loadMoves(path[0].fen, path.slice(1).map(n => n.uci), null, null); this.nodeId = mainEnd(this.tree, 'root'); },
  loadPgn(pgn, myColor) {
    const c = new Chess(); c.loadPgn(pgn);
    const H = c.getHeaders ? c.getHeaders() : c.header();
    const hist = c.history({ verbose: true });
    const start = H.FEN || START;
    this.loadMoves(start, hist.map(m => m.from + m.to + (m.promotion || '')), H, myColor);
  },
  loadDialog() {
    modal('Load a game or position', `<label>Paste a PGN (one game) or a FEN</label><textarea id="ld-t" rows="9"></textarea>`,
      [{ label: 'Cancel' }, {
        label: 'Load', cls: 'primary', onClick: box => {
          const t = $('#ld-t', box).value.trim(); if (!t) return false;
          try {
            if (/^[rnbqkpRNBQKP1-8\/]+ [wb] /.test(t)) { new Chess(t); this.loadMoves(t, [], null, null); }
            else { this.loadPgn(t, null); const u = (Store.S.chesscomUser || '').toLowerCase(); if (u && this.headers) { if ((this.headers.White || '').toLowerCase() === u) this.myColor = 'w'; else if ((this.headers.Black || '').toLowerCase() === u) this.myColor = 'b'; } }
            this.nodeId = 'root'; this.refresh();
          } catch (e) { toast('Could not read that PGN/FEN'); return false; }
        }
      }]);
  },
  mainline() { const out = [this.tree.nodes.root]; let id = 'root'; while (this.tree.nodes[id].children.length) { id = this.tree.nodes[id].children[0]; out.push(this.tree.nodes[id]); } return out; },
  async review(opts = {}) {
    if (this.reviewing) { this.reviewing = false; return; }
    const ml = this.mainline(); if (ml.length < 2) { toast('Load a game or play some moves first'); return; }
    let depth = 18, scope = 999;
    if (!opts.auto) {
      const choice = await modal('📊 Game Review', `<p class="small">Like Chess.com's Game Review: Stockfish 18 checks every move, rates it (Brilliant, Great, Book, Best, Excellent, Good, Inaccuracy, Mistake, Miss, Blunder), and works out each player's accuracy.</p>
        <label>Depth</label><select id="rv-d"><option value="18">Quick — depth 18</option><option value="20" selected>Standard — depth 20</option><option value="22">Deep — depth 22</option><option value="24">Deepest — depth 24 (slow)</option></select>
        <label>How much?</label><select id="rv-n"><option value="999" selected>Whole game</option><option value="40">First 20 moves</option><option value="24">Opening only (first 12 moves)</option></select>`,
        [{ label: 'Cancel', value: null }, { label: 'Start review', cls: 'primary', onClick: box => { box._v = { d: +$('#rv-d', box).value, n: +$('#rv-n', box).value }; }, value: 'ok' }]);
      if (choice !== 'ok') return;
      ({ d: depth, n: scope } = $('#modal-box')._v);
    } else { depth = opts.depth || 16; scope = opts.scope || 999; }
    engines(); this.reviewing = true; this.practice = null;
    const nodes = ml.slice(0, Math.min(ml.length, scope + 1));
    const ev = []; const rep = $('#an-report');
    $('#an-review').textContent = '■ Stop review';
    // book moves: in your files, on a named opening line, or common in the Lichess database (checked until the first non-book move)
    const book = new Set(); let inBook = true;
    for (let i = 1; i < nodes.length && inBook && i <= 30 && this.reviewing; i++) {
      const prevFen = nodes[i - 1].fen, n = nodes[i];
      if (repMovesAt(prevFen, null).moves.some(m => m.uci === n.uci) || isEcoBook(n.fen)) { book.add(n.id); continue; }
      if (!Store.S.lichessToken) { inBook = false; break; }
      rep.innerHTML = `<div class="small muted"><span class="spin"></span> Checking opening book… move ${Math.ceil(i / 2)}</div>`;
      try { const j = await explorerFetch(prevFen, 'lichess'); const tot = j.white + j.draws + j.black; const m = j.moves.find(x => x.san === n.san); const k = m ? m.white + m.draws + m.black : 0; if (k >= BOOK_MIN_GAMES && k / Math.max(1, tot) >= BOOK_MIN_SHARE) book.add(n.id); else inBook = false; await sleep(200); } catch (e) { inBook = false; }
    }
    const _prog = i => {
      rep.innerHTML = `<div class="small muted"><span class="spin"></span> Game Review… ${Math.ceil(i / 2)} of ${Math.ceil((nodes.length - 1) / 2)} moves checked</div><div class="prog" style="margin-top:6px"><div style="width:${Math.round(i / nodes.length * 100)}%"></div></div>`;
    };
    // MultiPV 2: the 2nd-best line is needed for Great (only good move) and Brilliant — single-PV can't tell.
    // The positions are shared out over the review pool; a stopped review keeps the moves checked so far, in order.
    const got = await RevPool.evalAll(nodes.map(n => n.fen), { depth, multipv: 2 }, _prog, () => !this.reviewing);
    for (let i = 0; i < nodes.length; i++) { if (!got[i]) break; ev[i] = got[i]; }
    const stopped = !this.reviewing; this.reviewing = false; $('#an-review').textContent = '📊 Game Review';
    const { info, ann } = classifyGame(nodes, ev, book); this.ann = ann;
    const H = this.headers || {};
    this.rev = { nodes, ev, info, names: { w: H.White || 'White', b: H.Black || 'Black' }, depth };
    if (this.myColor) for (const [id, x] of info) if (x.col === this.myColor && ['mistake', 'blunder', 'miss'].includes(x.cls) && x.best && (() => { const sg = x.col === 'w' ? 1 : -1; return winPct(sg * evalCp(x.before)) >= 20 && winPct(sg * evalCp(x.after)) <= 80; })()) {
      Notebook.add({ fen: x.fenB, color: x.col, answers: [x.best], answerSans: [x.bestSan], src: 'review', tol: true, from: this.myColor === 'w' ? H.Black : H.White, played: this.tree.nodes[id].san });
    }
    if (!stopped) this.saveReview();
    this.renderReview(stopped);
    this.refresh();
  },
  // store the compact review on the saved game (only when this game is one)
  saveReview() {
    const R = this.rev; if (!R || !this.savedGameId) return;
    const g = (Store.data.savedGames || []).find(x => x.id === this.savedGameId); if (!g) return;
    const packed = packReview(R, g.pgn); if (!packed) return;
    g.review = packed; R.saved = { date: packed.date, depth: packed.depth };
    Store.save();
  },
  // restore a saved review instantly (no engine run). Returns false when
  // there is no saved review, or the game has changed since it was saved.
  restoreSavedReview(g) {
    const R = g?.review; if (!R || R.v !== 1 || !Array.isArray(R.moves)) return false;
    if (R.h !== strHash(g.pgn || '')) return false;
    const nodes = this.mainline();
    if (R.n !== nodes.length - 1 || R.moves.length !== nodes.length - 1) return false;
    const ev = [];
    for (let i = 0; i < nodes.length; i++) {
      const line = i === 0 ? R.moves[0]?.e[0] : R.moves[i - 1]?.e[1];
      if (!line) return false;
      ev.push({ best: R.moves[i]?.b || null, line, lines: [line] });
    }
    const info = new Map(); this.ann = {};
    for (let i = 1; i < nodes.length; i++) {
      const m = R.moves[i - 1]; const node = nodes[i];
      const col = stm(nodes[i - 1].fen);
      let cls = m.c, acc = m.a, accSkip = !!m.k;
      if (R.cal !== 3) {
        // saved before the Chess.com calibration: re-score from the saved evals (Brilliant/Great/Book/Best/Miss kept as saved)
        const bC = evalCp(ev[i - 1].line), aC = evalCp(ev[i].line), sg = col === 'w' ? 1 : -1, wb = winPct(sg * bC), wa = winPct(sg * aC);
        if (!['brilliant', 'great', 'book', 'best', 'miss'].includes(cls)) cls = classify(bC, aC, col, node.uci, m.b).cls;
        acc = cls === 'book' ? 100 : Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.08 * Math.max(0, wb - wa)) - 3.1669));
        accSkip = cls !== 'book' && (wb >= 90 || wb <= 10) && wb - wa < 5;
      }
      info.set(node.id, { cls, col, acc, accSkip, before: ev[i - 1].line, after: ev[i].line, best: m.b, bestSan: m.s, fenB: nodes[i - 1].fen, ply: i });
      this.ann[node.id] = { cls, sym: CLS[cls]?.sym || '' };
    }
    this.rev = { nodes, ev, info, names: R.names || { w: 'White', b: 'Black' }, depth: R.depth, saved: { date: R.date, depth: R.depth } };
    this.renderReview(false);
    this.refresh();
    return true;
  },
  renderReview(stopped) {
    const R = this.rev; if (!R) return; const rep = $('#an-report');
    const sides = ['w', 'b'];
    const acc = c => { const a = [...R.info.values()].filter(x => x.col === c && !x.accSkip).map(x => x.acc); if (!a.length) return null; return accStretch(a.reduce((x, y) => x + y, 0) / a.length); }; // average of the moves that count, spread like Chess.com
    const order = ['brilliant', 'great', 'book', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    const cnt = (c, k) => [...R.info.values()].filter(x => x.col === c && x.cls === k).length;
    let h = `<div class="rv-sum">
      <div class="rv-head"><div></div>${sides.map(c => `<div class="rv-p ${this.myColor === c ? 'me' : ''}"><span class="pill ${c}">${c === 'w' ? 'White' : 'Black'}</span> ${esc(R.names[c])}${this.myColor === c ? ' (you)' : ''}</div>`).join('')}</div>
      <div class="rv-head"><div class="muted small">Accuracy</div>${sides.map(c => { const a = acc(c); const band = a == null ? '' : a >= 85 ? 'acc-hi' : a >= 70 ? 'acc-mid' : 'acc-lo'; return `<div class="rv-acc ${c} ${band}">${a == null ? '–' : a.toFixed(1)}</div>`; }).join('')}</div>
      ${order.map(k => `<div class="rv-row"><div><span class="rv-ic ${k}">${CLS[k].icon}</span> ${CLS[k].label}</div>${sides.map(c => `<div class="rv-n ${k}">${cnt(c, k) || '<span class="muted">0</span>'}</div>`).join('')}</div>`).join('')}
    </div>
    <div class="rv-graph" id="rv-graph"></div>`;
    const me = this.myColor;
    const key = [...R.info.entries()].filter(([id, x]) => ['mistake', 'blunder', 'miss'].includes(x.cls) && (!me || x.col === me));
    h += `<div class="row" style="margin-top:10px"><b class="small">Key moments${me ? ' (your moves)' : ''}</b><span style="flex:1"></span>${key.length ? `<button class="small primary" id="rv-prac">🎯 Practice ${me ? 'my' : 'these'} mistakes (${key.length})</button>` : ''}</div>`;
    if (!key.length) h += '<div class="small muted">No mistakes, misses or blunders' + (me ? ' by you' : '') + ' 👏</div>';
    for (const [id, x] of key) {
      const n = this.tree.nodes[id]; const p = this.tree.nodes[n.parent]; const num = fullmove(p.fen) + (stm(p.fen) === 'w' ? '.' : '…');
      h += `<div class="fb ${x.cls}" style="margin-top:6px;cursor:pointer" data-id="${id}"><div class="t"><span class="rv-ic ${x.cls}">${CLS[x.cls].icon}</span> ${num} ${esc(n.san)} — ${CLS[x.cls].label}</div><div class="small">${fmtScore(x.before)} → ${fmtScore(x.after)} · Best: <b>${esc(x.bestSan || '?')}</b></div></div>`;
    }
    if (R.saved) {
      const dl = new Date(R.saved.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      h = `<div class="small muted" style="margin-bottom:8px">💾 Saved review — ${dl}, depth ${R.saved.depth} <button class="small" id="rv-rerun">↻ Re-run</button></div>` + h;
    }
    if (stopped) h = '<div class="small muted">Review stopped early — results so far:</div>' + h;
    rep.innerHTML = h;
    $$('.fb[data-id]', rep).forEach(d => d.onclick = () => { this.nodeId = d.dataset.id; this.refresh(); });
    if ($('#rv-rerun')) $('#rv-rerun').onclick = () => this.review();
    if ($('#rv-prac')) $('#rv-prac').onclick = () => this.startPractice(key.map(([id]) => id));
    this.drawGraph();
  },
  drawGraph() {
    const R = this.rev; const el = $('#rv-graph'); if (!R || !el) return;
    const N = R.ev.length; if (N < 2) { el.innerHTML = ''; return; }
    const W = 600, Hh = 110, x = i => i / (N - 1) * W, y = i => Hh - winPct(evalCp(R.ev[i].line)) / 100 * Hh;
    let d = `M0,${Hh} `; for (let i = 0; i < N; i++) d += `L${x(i).toFixed(1)},${y(i).toFixed(1)} `; d += `L${W},${Hh} Z`;
    const cur = R.nodes.findIndex(n => n.id === this.nodeId);
    let dots = '';
    for (const [id, inf] of R.info) { const big = ['brilliant', 'great', 'blunder'].includes(inf.cls); dots += `<circle cx="${x(inf.ply)}" cy="${y(inf.ply)}" r="${big ? 4.5 : 3}" fill="${clsColor(inf.cls)}" stroke="#222" stroke-width="1"/>`; }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" style="width:100%;height:110px;display:block;cursor:pointer;border-radius:6px;background:#403d39">
      <path d="${d}" fill="#f4f4f4"/><line x1="0" x2="${W}" y1="${Hh / 2}" y2="${Hh / 2}" stroke="#999" stroke-dasharray="3 3" stroke-width="1"/>
      ${cur >= 0 ? `<line x1="${x(cur)}" x2="${x(cur)}" y1="0" y2="${Hh}" stroke="#6aa9ff" stroke-width="2"/>` : ''}${dots}</svg>`;
    el.firstElementChild.onclick = e => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.round((e.clientX - r.left) / r.width * (N - 1)); this.nodeId = R.nodes[Math.max(0, Math.min(N - 1, i))].id; this.refresh(); };
  },
  coachCard() {
    const el = $('#an-coach'); if (!el) return;
    const inf = this.rev?.info.get(this.nodeId);
    if (this.practice) return;
    if (!inf) { el.innerHTML = ''; el.style.display = 'none'; return; }
    { const nn = this.tree.nodes[this.nodeId]; if (nn?.uci) this.board.setBadge({ sq: nn.uci.slice(2, 4), cls: inf.cls });
      // stepping forward onto a Brilliant move: spin + sparkle + sound (once per arrival)
      if (inf.cls === 'brilliant' && nn?.uci && this._fxFrom === nn.parent && this._fxAt !== this.nodeId) { this._fxAt = this.nodeId; this.board.celebrate(nn.uci.slice(2, 4)); Sound.play('brilliant'); }
      if (inf.cls !== 'brilliant') this._fxAt = null; }
    this._fxFrom = this.nodeId;
    const n = this.tree.nodes[this.nodeId]; const good = ['brilliant', 'great', 'book', 'best', 'excellent', 'good'].includes(inf.cls);
    const phr = { brilliant: 'is brilliant!!', great: 'is a great move!', book: 'is a book move', best: 'is the best move', excellent: 'is excellent', good: 'is good', inaccuracy: 'is an inaccuracy', mistake: 'is a mistake', miss: 'is a miss — you could have punished the last move', blunder: 'is a blunder' }[inf.cls];
    el.style.display = '';
    el.innerHTML = `<div class="fb ${inf.cls}"><div class="t"><span class="rv-ic ${inf.cls}">${CLS[inf.cls].icon}</span> ${esc(n.san)} ${phr}</div>
      <div class="small">Eval: ${fmtScore(inf.before)} → <b>${fmtScore(inf.after)}</b>${!good || (inf.cls !== 'best' && inf.cls !== 'book') ? ` · Best was <b>${esc(inf.bestSan || '?')}</b>` : ''}</div>
      ${!good && inf.before?.pv?.length ? `<div class="small muted" style="margin-top:2px">Best line: ${esc(pvToSan(inf.fenB, inf.before.pv, 8))} <button class="small" id="co-showline">Show on board</button></div>` : ''}</div>`;
    if (inf.best && inf.cls !== 'best' && inf.cls !== 'book') this.board.setArrows([{ from: inf.best.slice(0, 2), to: inf.best.slice(2, 4), color: 'g', op: .75 }]);
    const sl = $('#co-showline'); if (sl) sl.onclick = () => { let id = n.parent; for (const u of inf.before.pv.slice(0, 8)) { const nid = addChild(this.tree, id, u); if (!nid) break; id = nid; } this.nodeId = this.tree.nodes[n.parent].children.find(c => this.tree.nodes[c].uci === inf.best) || id; this.refresh(); };
  },
  // ---- practice your mistakes: find the better move ----
  startPractice(ids) {
    this.practice = { ids, i: 0, ok: 0, tries: 0 }; $('#an-coach').style.display = '';
    this.engine.stop(); this.nextPuzzle();
  },
  nextPuzzle() {
    const P = this.practice; const el = $('#an-coach');
    if (P.i >= P.ids.length) { el.innerHTML = `<div class="fb best"><div class="t">🎯 Practice done — ${P.ok}/${P.ids.length} found on the first try</div><div class="small"><button class="small" id="pr-again">Again</button> <button class="small" id="pr-exit">Back to review</button></div></div>`; $('#pr-again').onclick = () => this.startPractice(P.ids); $('#pr-exit').onclick = () => { this.practice = null; this.refresh(); }; Sound.play('end'); return; }
    const id = P.ids[P.i]; const inf = this.rev.info.get(id); const n = this.tree.nodes[id];
    P.first = true; P.cur = { id, inf, fen: inf.fenB };
    this.board.setOrientation(inf.col); this.board.set(inf.fenB, null, false, true);
    const num = fullmove(inf.fenB) + (inf.col === 'w' ? '.' : '…');
    el.innerHTML = `<div class="fb info"><div class="t">🎯 Puzzle ${P.i + 1}/${P.ids.length}: find a better move for ${inf.col === 'w' ? 'White' : 'Black'}</div><div class="small">In the game you played ${num} ${esc(n.san)} (${CLS[inf.cls].label.toLowerCase()}). Make your move on the board.</div>
      <div class="row" style="margin-top:6px"><button class="small" id="pr-show">Show answer</button><button class="small" id="pr-skip">Skip</button><button class="small" id="pr-exit">Exit practice</button></div><div class="small" id="pr-res" style="margin-top:6px"></div></div>`;
    $('#pr-show').onclick = () => { P.first = false; this.board.setArrows([{ from: inf.best.slice(0, 2), to: inf.best.slice(2, 4), color: 'g' }]); $('#pr-res').innerHTML = `Best: <b>${esc(inf.bestSan)}</b> — ${esc(pvToSan(inf.fenB, inf.before.pv || [], 6))}`; };
    $('#pr-skip').onclick = () => { P.i++; this.nextPuzzle(); };
    $('#pr-exit').onclick = () => { this.practice = null; this.board.setOrientation(this.myColor || 'w'); this.refresh(); };
  },
  async practiceMove(uci) {
    const P = this.practice; const c = P.cur; const m = tryMove(c.fen, uci); if (!m || P.busy) return;
    this.board.set(m.fen, { from: m.from, to: m.to });
    const res = $('#pr-res'); let ok = m.uci === c.inf.best;
    if (!ok) {
      P.busy = true; res.innerHTML = '<span class="spin"></span> checking…';
      const r = await ENG.eval.queue(m.fen, { depth: 14 }); P.busy = false;
      const t = terminalEval(m.fen); const aft = t ? evalCp(t) : evalCp(r.lines[0]); const s = c.inf.col === 'w' ? 1 : -1;
      ok = winPct(s * evalCp(c.inf.before)) - winPct(s * aft) < 5;
    }
    if (ok) { if (P.first) P.ok++; Sound.play('ok'); res.innerHTML = `<span class="big-ok">✓ ${esc(m.san)} — ${m.uci === c.inf.best ? 'the best move!' : 'good enough, close to best (' + esc(c.inf.bestSan) + ')'}</span>`; setTimeout(() => { P.i++; this.nextPuzzle(); }, 1300); }
    else { P.first = false; Sound.play('bad'); res.innerHTML = `<span class="big-bad">✗ ${esc(m.san)} isn't better — try again</span>`; setTimeout(() => this.board.set(c.fen, null, false, true), 700); }
  },
  // find where the game left your files and remember it for the banner, the move list and the board arrow
  computePrep() {
    this.prepInfo = null; const ml = this.mainline(); if (ml.length < 2 || ml[0].fen !== START) return;
    // check the side you're analyzing (game color, else the side at the bottom); only if you have no files for
    // that side, try the other one — so a Black Sicilian game is never judged by your White anti-Sicilian file
    const me = this.side(); const colors = this.myColor ? [this.myColor] : (Store.data.files.some(f => f.color === me) ? [me] : [me === 'w' ? 'b' : 'w']);
    for (const c of colors) {
      const r = prepCheck(ml.map(n => n.fen), ml.slice(1).map(n => n.uci), c, ml.slice(1).map(n => n.san));
      if (r.status === 'nofile') continue;
      const devNode = r.ply != null && r.ply < ml.length - 1 ? ml[r.ply + 1] : null;
      this.prepInfo = { ...r, color: c, devId: devNode?.id || null, beforeId: ml[r.ply]?.id || null, moves: Math.floor(((r.ply || 0) + 1) / 2) };
      if (r.status === 'dev' || this.myColor) break;
    }
  },
  prepBanner() {
    const el = $('#an-prepbar'); if (!el) return; const P = this.prepInfo;
    if (!P) { el.innerHTML = ''; return; }
    const before = P.beforeId ? this.tree.nodes[P.beforeId] : null; const num = before ? fullmove(before.fen) + (stm(before.fen) === 'w' ? '.' : '…') : '';
    const cnt = `${P.moves} move${P.moves === 1 ? '' : 's'}`;
    let h = '';
    if (P.status === 'dev') h = `<div class="fb mistake"><div class="t">📖 You left your prep at ${num} ${esc(P.played)}</div><div class="small">You followed your file for ${cnt}. Your file "${esc(P.file)}" plays <b>${P.expected.map(esc).join(' / ')}</b> here (blue arrow). <button class="small" data-pj="dev">Show me</button></div></div>`;
    else if (P.status === 'opp') h = `<div class="fb inaccuracy"><div class="t">📖 Your opponent left your prep at ${num} ${esc(P.played)}</div><div class="small">You followed your file for ${cnt}. You had prepared <b>${P.expected.map(esc).join(' / ')}</b>. <button class="small" data-pj="dev">Show me</button></div></div>`;
    else if (P.status === 'end') h = `<div class="fb good"><div class="t">📖 You followed your prep to the end of the line (${cnt})</div><div class="small">${P.body}</div></div>`;
    else if (P.status === 'full') h = `<div class="fb best"><div class="t">📖 The whole game stayed inside your prep</div></div>`;
    if (P.status === 'dev') {
      const key = fenKey(P.fen) + '|' + P.color;
      const inNb = (Store.data.notebook || []).some(x => fenKey(x.fen) === fenKey(P.fen) && x.color === P.color);
      if ((Store.data.dismissedPrep || []).includes(key)) { /* dismissed — don't suggest again */ }
      else if (inNb) h += `<div class="small muted" style="margin-top:6px">📓 Already in your Notebook.</div>`;
      else h += `<div class="fb info" style="margin-top:8px"><div class="t">📓 Add this missed prep to your Notebook?</div><div class="small">After ${esc(P.played)}, your file plays <b>${P.expected.map(esc).join(' / ')}</b> — preview it on the board with “Show me” first. Only added if you tap Add.</div><div class="row" style="margin-top:6px"><button class="small primary" data-nb-add="1">Add to Notebook</button><button class="small" data-nb-dismiss="1">Dismiss</button></div></div>`;
    }
    el.innerHTML = h;
    $$('[data-pj]', el).forEach(b => b.onclick = () => { if (P.devId) { this.nodeId = P.devId; this.refresh(); } });
    const nbAdd = $('[data-nb-add]', el); if (nbAdd) nbAdd.onclick = () => { Notebook.add({ fen: P.fen, color: P.color, answers: P.expectedUci, answerSans: P.expected, src: 'prep', from: P.file, played: P.played }); toast('Added to Notebook 📓'); this.prepBanner(); };
    const nbDis = $('[data-nb-dismiss]', el); if (nbDis) nbDis.onclick = () => { (Store.data.dismissedPrep ||= []).push(fenKey(P.fen) + '|' + P.color); Store.save(); this.prepBanner(); };
  },
  // blue arrow for the move your repertoire prefers here (main move of each matching file)
  repArrow(n) {
    // only on YOUR turn (the side you analyze as) — on the opponent's turn it would point at their move
    if (this.practice || Store.S.arrowRep === false || stm(n.fen) !== this.side()) { this.board.setBase([]); return; }
    let hits = (repIndex().get(fenKey(n.fen)) || []).filter(h => h.file.color === this.side() && h.node.children.length);
    // 💤 resting files: their arrow only shows when no other (awake) file reaches this position
    if (hits.some(h => !h.file.rest)) hits = hits.filter(h => !h.file.rest);
    const seen = new Set(), out = [];
    for (const h of hits) { const c = h.node.children[0]; const k = c && h.file.tree.nodes[c]; if (k && !seen.has(k.uci)) { seen.add(k.uci); out.push({ from: k.uci.slice(0, 2), to: k.uci.slice(2, 4), color: 'b', op: .85 }); } }
    this.board.setBase(out);
  },
  // the side you're analyzing as: your color in a loaded game, otherwise the side at the bottom of the board
  side() { return this.myColor || this.board.orientation; },
  // Typing in your own moves (no game loaded): if you go back and play a DIFFERENT move, it becomes the main
  // line (the old move drops to a sideline you can delete). In a loaded game, a new move stays a sideline so
  // the game record is kept.
  addMove(m) {
    const p = this.tree.nodes[this.nodeId]; const before = new Set(p.children);
    const id = addChild(this.tree, this.nodeId, m); if (!id) return;
    if (!before.has(id) && before.size && !this.headers && !this.savedGameId) promote(this.tree, id);
    this.nodeId = id; this.refresh();
  },
  promoteMove() { if (this.nodeId === 'root') return; promote(this.tree, this.nodeId); this.refresh(); },
  // delete the current move and everything after it (Undo in the toast)
  deleteMove() {
    if (this.nodeId === 'root' || this.practice) return;
    const snap = JSON.stringify(this.tree), at = this.nodeId, san = this.tree.nodes[at].san;
    this.nodeId = removeNode(this.tree, at);
    if (this.rev) { this.rev = null; this.ann = {}; $('#an-coach').style.display = 'none'; }
    this.refresh();
    toast('', 6000); $('#toast').innerHTML = `Deleted <b>${esc(san)}</b> and the moves after it <button class="small" id="an-undo" style="margin-left:6px">Undo</button>`;
    $('#an-undo').onclick = () => { this.tree = JSON.parse(snap); this.nodeId = at; this.refresh(); $('#toast').style.display = 'none'; };
  },
  panels() { panelize($('#an-side'), 'ana'); },
  prepArrow() {
    const P = this.prepInfo; if (!P || P.status !== 'dev' || !P.expectedUci || Store.S.arrowRep === false) return;
    // shown on the position BEFORE the deviation (where that move was to be played), not after it
    if (this.nodeId !== P.beforeId) return;
    const extra = P.expectedUci.map(u => ({ from: u.slice(0, 2), to: u.slice(2, 4), color: 'b', w: .2, op: .9 }));
    this.board.setArrows([...(this.board.arrows || []).filter(a => a.color !== 'b'), ...extra]);
  },
  prep() {
    const ml = this.mainline(); const my = this.myColor;
    if (ml.length < 2) { toast('Load a game first'); return; }
    this.computePrep(); this.prepBanner(); this.refresh();
    const colors = my ? [my] : ['w', 'b'];
    let h = '';
    for (const c of colors) {
      const r = prepCheck(ml.map(n => n.fen), ml.slice(1).map(n => n.uci), c);
      h += `<div class="dr-opt cmp f${c} fb ${r.cls}"><span class="small muted">${c === 'w' ? '♔ As White' : '♚ As Black'}</span>
        <span class="dr-t" title="${esc((r.files || []).join(', '))}">${r.files?.length ? esc(r.files.join(', ')) : 'No file covers this game'}</span>
        <span class="small" style="font-weight:600">${r.title}</span><span class="small">${r.body}</span></div>`;
    }
    $('#an-report').innerHTML = `<div class="dr-grid cmp-grid" style="margin-top:8px">${h}</div>`;
  },
  saveLine() {
    const files = Store.data.files; if (!files.length) { toast('Create a file in Repertoire first'); return; }
    const path = pathTo(this.tree, this.nodeId); if (path.length < 2) { toast('Go to a move first — the line from the start up to that move is saved'); return; }
    if (path[0].fen !== START) { toast('Only lines from the normal starting position can be saved to files'); return; }
    // pick the file automatically: the one (your color first) that already contains the deepest position of this line
    let pick = null, depth = -1; const want = this.side();
    for (let k = path.length - 1; k >= 1 && !pick; k--) {
      const hits = (repIndex().get(fenKey(path[k].fen)) || []).filter(h => h.node.id !== 'root');
      const h = hits.find(x => x.file.color === want) || hits[0]; if (h) { pick = h.file.id; depth = k; }
    }
    if (!pick) { const f0 = files.find(f => f.color === want); pick = f0 && f0.id; }
    modal('Save line to file', `<p class="small">${esc(path.slice(1).map(n => n.san).join(' '))}</p>${depth > 0 ? `<p class="small muted">Picked the file that already has this line up to move ${Math.ceil(depth / 2)} — change it if you like.</p>` : ''}<label>File</label><select id="sv-f">${files.map(f => `<option value="${f.id}" ${f.id === pick ? 'selected' : ''}>${esc(f.name)} (${f.color === 'w' ? 'White' : 'Black'})</option>`).join('')}</select>`,
      [{ label: 'Cancel' }, { label: 'Save', cls: 'primary', onClick: box => { const f = files.find(x => x.id === $('#sv-f', box).value); let id = 'root'; for (const n of path.slice(1)) id = addChild(f.tree, id, n.uci); Store.save(); toast('Saved to ' + f.name); } }]);
  },
  onShow() {
    { const v = document.getElementById('v-ana'); let bar = document.getElementById('an-backbar'); if (this.lookBack && !bar) { bar = document.createElement('div'); bar.id = 'an-backbar'; bar.className = 'card row small'; bar.style.cssText = 'flex:1 1 100%;margin-bottom:8px;align-items:center'; bar.innerHTML = '<span>🔍 Looking at a practice position — the best move is the main line, your move the side line.</span><span class="sp"></span><button class="small primary" id="an-backdrill">↩ Back to drill</button>'; v.prepend(bar); } else if (!this.lookBack && bar) bar.remove(); }
    this.refresh();
  },
  onHide() { this.engine?.stop(); },
};

// compare a game with your files
function prepCheck(fens, ucis, color, sans) {
  const files = awake(Store.data.files).filter(f => f.color === color);
  let names = []; const ret = o => ({ ...o, files: names });
  if (!files.length) return ret({ status: 'nofile', cls: 'info', title: 'No files for this color', body: `You have no ${color === 'w' ? 'White' : 'Black'} opening files yet.` });
  for (let i = 0; i < ucis.length; i++) {
    const fen = fens[i]; const rb = repMovesAt(fen, color); if (rb.inBook) names = [...new Set(rb.hits.map(h => h.file.name))];
    const mvNum = fullmove(fen) + (stm(fen) === 'w' ? '.' : '…');
    const played = sans?.[i] || tryMove(fen, ucis[i])?.san || ucis[i];
    if (!rb.inBook) {
      if (i === 0) return ret({ status: 'nofile', cls: 'info', title: 'Not covered by your files', body: 'The game\'s starting position isn\'t in any file.', ply: 0 });
      return ret({ status: 'end', cls: 'info', title: 'Out of book', body: `Left your files at ${mvNum}`, ply: i });
    }
    if (!rb.moves.length) return ret({ status: 'end', cls: 'good', title: `Followed your prep to the end of the line (${Math.floor((i + 1) / 2)} move${Math.floor((i + 1) / 2) === 1 ? '' : 's'})`, body: `Your file stops at ${mvNum} — consider extending it with what you played: <b>${esc(played)}</b>.`, ply: i });
    const ok = rb.moves.find(m => m.uci === ucis[i]);
    if (ok) continue;
    if (stm(fen) === color) return ret({ status: 'dev', hits: rb.moves.map(m => ({ fileId: m.file.id, nodeId: m.node.id })), fen, cls: 'mistake', title: `You deviated at ${mvNum} ${esc(played)}`, body: `Your file "${esc(rb.moves[0].file.name)}" plays <b>${rb.moves.map(m => esc(m.san)).join(' / ')}</b>.` + (rb.moves[0].node.note ? `<div class="note-view">${esc(rb.moves[0].node.note)}</div>` : ''), ply: i, played, expected: rb.moves.map(m => m.san), expectedUci: rb.moves.map(m => m.uci), file: rb.moves[0].file.name });
    return ret({ status: 'opp', cls: 'inaccuracy', title: `Opponent left your prep at ${mvNum} ${esc(played)}`, body: `You've prepared ${rb.moves.map(m => esc(m.san)).join(', ')} here. Consider adding ${esc(played)} to your file.`, ply: i, played, expected: rb.moves.map(m => m.san), expectedUci: rb.moves.map(m => m.uci), file: rb.moves[0].file.name });
  }
  return { status: 'full', cls: 'best', title: 'Whole game stayed inside your prep', body: '', ply: ucis.length };
}

// ===================================================================
// My Games (Chess.com)
// ===================================================================
const Games = {
  openAt(id, ply) { const g = Store.data.games.find(x => x.id === id); if (!g) return; try { Ana.loadPgn(g.pgn, g.my); } catch (e) { toast('Could not read this game'); return; } let nid = 'root'; for (let i = 0; i < ply; i++) nid = Ana.tree.nodes[nid].children[0] || nid; Ana.nodeId = nid; switchView('ana'); Ana.prep(); },
  filter: null, loading: false,
  init() {
    const v = $('#v-games');
    v.innerHTML = `<div class="side" style="max-width:1150px;flex:1 1 100%">
      <div class="gm-tabs" id="gm-tabs">${[['games', '🎮 Games'], ['tree', '🌳 Openings'], ['weak', '📉 Weak spots'], ['saved', '⭐ Saved']].map(([k, t]) => `<button data-gt="${k}">${t}</button>`).join('')}</div>
      <div class="gm-pane" id="gm-p-games">
      <div class="card"><h3>Find games <span class="sp"></span><span class="small muted" id="gm-who"></span><button class="small" id="gm-fetch" title="Check Chess.com for new games now">↻ Check for new games</button><button class="small" id="gm-paste">Paste PGN</button></h3>
        <div class="row gm-filt"><select id="gm-fc"><option value="">White &amp; Black</option><option value="w">As White</option><option value="b">As Black</option></select>
          <select id="gm-fr"><option value="">Any result</option><option value="W">Wins</option><option value="D">Draws</option><option value="L">Losses</option></select>
          <input type="text" id="gm-q" placeholder="Opponent…" style="width:140px"><input type="text" id="gm-fo" placeholder="Opening…" style="width:150px">
          <select id="gm-tc" title="Also used by the Openings tree, Weak spots and the drill from your games"><option value="all">All time controls</option><option value="bullet">Bullet</option><option value="blitz">Blitz</option><option value="rapid">Rapid</option><option value="daily">Daily</option><option value="classical">Classical</option></select>
          <select id="gm-per" title="Also used by the Openings tree, Weak spots and the drill from your games"><option value="all">All time</option><option value="1">Last month</option><option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option><option value="24">Last 2 years</option></select>
          <button class="small" id="gm-freset">Reset</button></div>
        <div class="small muted" id="gm-st" style="margin-top:4px"></div>
      </div>
      <div class="card"><h3>Games <span class="sp"></span><button class="small" id="gm-clr" style="display:none">Clear filter</button></h3><div id="gm-qres" class="small muted" style="margin-bottom:4px"></div><div id="gm-list"></div></div>
      </div>
      <div class="gm-pane" id="gm-p-tree">
        <div class="card" id="gm-cov"><h3>🗺 Repertoire coverage <span class="sp"></span><span class="cov-tg" id="gm-covc"><button class="small" data-c="w">White</button><button class="small" data-c="b">Black</button></span></h3><div id="gm-covt" class="small muted">No games loaded.</div></div>
      <div class="card"><h3>Your openings <span class="sp"></span><span class="small muted">click a row to filter</span></h3><div id="gm-stats" class="small muted">No games loaded.</div></div>
      </div>
      <div class="gm-pane" id="gm-p-weak">
        <div class="card" id="gm-weak"><h3>📉 Weak spots — lines that cost you the most points <span class="sp"></span><button class="small primary" id="gm-gdrill">🎯 Drill where I left my prep</button></h3><div id="gm-weakt" class="small muted">No games loaded.</div></div>
      </div>
      <div class="gm-pane" id="gm-p-saved">
      <div class="card"><h3>⭐ Saved games <span class="sp"></span><span class="small muted">tap ★ on any game below to save it here</span></h3><div id="gm-saved" class="small muted">No saved games yet.</div></div>
      </div>
    </div>`;
    // Dec 24: games download by themselves from the Chess.com username in Settings — this card only filters them
    const GF = Store.S.gmF ||= {}; const fset = (id, k) => { const el = $(id); el.value = GF[k] || ''; el.oninput = () => { GF[k] = el.value; Store.save(); this.render(); }; };
    fset('#gm-fc', 'c'); fset('#gm-fr', 'r'); fset('#gm-fo', 'o');
    // time control + period: My Games' own filter (moved out of the sidebar, Dec 24) — still the one the Openings tree, Weak spots and game drills use
    $('#gm-tc').value = Store.S.myTc || 'all'; $('#gm-per').value = Store.S.myPeriod || 'all';
    $('#gm-tc').onchange = $('#gm-per').onchange = () => { Store.S.myTc = $('#gm-tc').value; Store.S.myPeriod = $('#gm-per').value; Store.save(); Drill._gd = null; this.render(); };
    $('#gm-freset').onclick = () => { Store.S.gmF = {}; Store.S.myTc = 'all'; Store.S.myPeriod = 'all'; $('#gm-q').value = ''; ['#gm-fc', '#gm-fr', '#gm-fo'].forEach(x => $(x).value = ''); $('#gm-tc').value = $('#gm-per').value = 'all'; Store.save(); Drill._gd = null; this.render(); };
    $('#gm-fetch').onclick = () => { if (!Store.S.chesscomUser) { toast('Add your Chess.com username in ⚙ Settings first'); return; } syncGames({ force: true }); };
    $('#gm-who').textContent = Store.S.chesscomUser ? `Chess.com: ${Store.S.chesscomUser} — loads by itself` : 'Add your Chess.com username in ⚙ Settings';
    $('#gm-paste').onclick = () => this.paste();
    $('#gm-q').oninput = () => this.render();
    $('#gm-clr').onclick = () => { this.filter = null; this.render(); };
    $('#gm-gdrill').onclick = () => Drill.startGames();
    $$('[data-gt]', v).forEach(b => b.onclick = () => this.tab(b.dataset.gt));
    if (Store.S.gmTab === 'ins') Store.S.gmTab = 'games';
    Insights.init(); this.tab(Store.S.gmTab || 'games', true);
    setTimeout(() => BanCheck.run(), 5000); // look up opponents' account status in the background
    setTimeout(() => warmEco(() => Insights.prepare().then(() => Harvest.run())), 2500); // opening names + Insights numbers, while you're on Home
  },
  // sub-tabs inside My Games, so no page gets too long
  tab(t, quiet) {
    if (this.cur === 'ins' && t !== 'ins') Insights.onHide();
    this.cur = t; Store.S.gmTab = t; if (!quiet) Store.save();
    $$('#gm-tabs [data-gt]').forEach(b => b.classList.toggle('on', b.dataset.gt === t));
    $$('.gm-pane').forEach(p => p.style.display = p.id === 'gm-p-' + t ? '' : 'none');
    if (Cur !== 'games') return;
    if (t === 'ins') { Insights.onShow(); return; }
    // keep a tab as drawn until something it shows changes (fast switching between tabs)
    const D = Store.data, S = Store.S, key = [D.games.length, D.games[0]?.id, Object.keys(D.gstats || {}).length, S.myTc, S.myColor, S.myPeriod, S.months, D.files.length, D.files.reduce((a, f) => a + Object.keys(f.tree.nodes).length, 0), Object.keys(D.oppSt || {}).length, (D.savedGames || []).length, this.filter, this._dirty].join('|');
    const pane = $('#gm-p-' + t); (this._tk ||= {});
    if (this._tk[t] === key && pane && pane.textContent.trim().length > 40) return;
    this._tk[t] = key; this._dirty = false;
    if (t === 'tree') this.renderCov(filteredGames());
    else if (t === 'weak') { const all = filteredGames(); const wl = all.length ? weakSpots(all, 10) : []; if (all.length) { $('#gm-weakt').innerHTML = weakHtml(wl, false); wireWeak($('#gm-weakt'), wl); } else $('#gm-weakt').textContent = 'No games loaded.'; }
    else this.render();
  },
  fromChesscom(g, user) {
    const u = user.toLowerCase(); const my = g.white.username.toLowerCase() === u ? 'w' : g.black.username.toLowerCase() === u ? 'b' : null; if (!my) return null;
    const me = my === 'w' ? g.white : g.black;
    const draws = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
    const res = me.result === 'win' ? 'W' : draws.includes(me.result) ? 'D' : 'L';
    const ecoUrl = (g.pgn.match(/\[ECOUrl "([^"]*)"/) || [])[1] || g.eco || '';
    // clock left after every move, in tenths of a second (for the Insights time stats)
    const clk = [...g.pgn.matchAll(/\[%clk (\d+):(\d+):([\d.]+)\]/g)].map(m => Math.round((+m[1] * 3600 + +m[2] * 60 + +m[3]) * 10));
    const opp = my === 'w' ? g.black : g.white;
    const term = me.result === 'timeout' ? 'lost-time' : opp.result === 'timeout' ? 'won-time' : me.result === 'timevsinsufficient' ? 'time-draw' : '';
    return { rated: g.rated !== false, clk: clk.length ? clk : undefined, tcs: g.time_control, term, id: g.url || uid(), url: g.url, user, pgn: g.pgn.replace(/ ?\{\[%clk[^}]*\}/g, ''), my, res, end: (g.end_time || 0) * 1000, tc: g.time_class, white: g.white.username, black: g.black.username, wr: g.white.rating, br: g.black.rating, opening: openingName(ecoUrl, g.pgn) };
  },
  paste() {
    modal('Paste games (PGN)', `<p class="small muted">Paste one or many games. On chess.com: Games → Archive → select → Download. Your username is used to know which side you played.</p>
      <label>Your username</label><input type="text" id="gp-u" value="${esc(Store.S.chesscomUser)}">
      <label>PGN</label><textarea id="gp-t" rows="10"></textarea><label>Or a .pgn file</label><input type="file" id="gp-f" accept=".pgn,.txt">`,
      [{ label: 'Cancel' }, {
        label: 'Import', cls: 'primary', onClick: async box => {
          const u = $('#gp-u', box).value.trim(); let t = $('#gp-t', box).value; const f = $('#gp-f', box).files[0]; if (f) t += '\n\n' + await f.text();
          if (!u) { toast('Enter your username'); return false; }
          Store.S.chesscomUser = u; syncFeatured();
          const parts = t.split(/\n\s*\n(?=\s*\[Event)/).map(s => s.trim()).filter(Boolean); const out = [];
          for (const p of parts) {
            const H = {}; for (const m of p.matchAll(/\[(\w+) "([^"]*)"\]/g)) H[m[1]] = m[2];
            const my = (H.White || '').toLowerCase() === u.toLowerCase() ? 'w' : (H.Black || '').toLowerCase() === u.toLowerCase() ? 'b' : null; if (!my) continue;
            const res = H.Result === '1/2-1/2' ? 'D' : (H.Result === '1-0') === (my === 'w') ? 'W' : 'L';
            const d = (H.UTCDate || H.Date || '').replace(/\./g, '-');
            out.push({ id: H.Link || uid(), url: H.Link, pgn: p, my, res, end: Date.parse(d) || 0, tc: '', white: H.White, black: H.Black, wr: H.WhiteElo, br: H.BlackElo, opening: openingName(H.ECOUrl || '', p) });
          }
          if (!out.length) { toast('No games found where "' + u + '" played'); return false; }
          const seen = new Set(Store.data.games.map(g => g.id)); Store.data.games = [...out.filter(g => !seen.has(g.id)), ...Store.data.games].sort((a, b) => b.end - a.end);
          await Store.saveGames(); Store.save(); this.render(); toast(`Imported ${out.length} games`);
        }
      }]);
  },
  prepOf(g) {
    const sig = repSig();
    if (g._prep && g._prepVer === sig) return g._prep;
    try {
      const gm = GameMoves.get(g); if (gm.bad) throw 0;
      const r = prepCheck(gm.fens, gm.ucis.slice(0, 40), g.my, gm.sans);
      Object.defineProperty(g, '_prep', { value: r, writable: true, enumerable: false, configurable: true });
    } catch (e) { Object.defineProperty(g, '_prep', { value: { status: 'err', title: 'Could not read', cls: 'info', body: '' }, writable: true, enumerable: false, configurable: true }); }
    Object.defineProperty(g, '_prepVer', { value: sig, writable: true, enumerable: false, configurable: true });
    return g._prep;
  },
  oppName(g) { return g.my === 'w' ? g.black : g.white; },
  // ---- Coverage map: a sunburst of the first moves of your games. Each ring is one move deeper,
  // each slice is sized by how many games went that way. Blue = still in your files,
  // red = the opponent played something your files don't cover, orange = you left your own file, grey = after that.
  renderCov(games) {
    const el = $('#gm-covt'); if (!el) return;
    const col = this.covCol ||= (Store.S.chesscomUser && games.filter(g => g.my === 'b').length > games.filter(g => g.my === 'w').length ? 'b' : 'w');
    $$('#gm-covc button').forEach(b => { b.classList.toggle('on', b.dataset.c === col); b.onclick = () => { this.covCol = b.dataset.c; this.renderCov(filteredGames()); }; });
    const G = games.filter(g => g.my === col);
    if (!G.length) { el.innerHTML = `No games as ${col === 'w' ? 'White' : 'Black'} loaded.`; return; }
    const have = new Set(); for (const f of Store.data.files) if (f.color === col) for (const n of Object.values(f.tree.nodes)) have.add(fenKey(n.fen));
    const DEPTH = 10; const root = { n: 0, pts: 0, kids: new Map(), st: 'in', sans: [], ucis: [] };
    for (const g of G) {
      let gm; try { gm = GameMoves.get(g); } catch (e) { continue; } if (!gm || gm.fens[0].split(' ')[0] !== START.split(' ')[0]) continue;
      const pt = g.res === 'W' ? 1 : g.res === 'D' ? .5 : 0; root.n++; root.pts += pt;
      let cur = root;
      for (let i = 0; i < Math.min(DEPTH, gm.sans.length); i++) {
        let k = cur.kids.get(gm.sans[i]);
        if (!k) {
          const inF = have.has(fenKey(gm.fens[i + 1]));
          const mine = stm(gm.fens[i]) === col;
          const st = cur.st === 'in' ? (inF ? 'in' : mine ? 'left' : 'gap') : 'out';
          k = { n: 0, pts: 0, kids: new Map(), st, san: gm.sans[i], sans: [...cur.sans, gm.sans[i]], ucis: [...cur.ucis, gm.ucis[i]], ply: i };
          cur.kids.set(gm.sans[i], k);
        }
        k.n++; k.pts += pt; cur = k;
      }
    }
    if (!root.n) { el.innerHTML = 'No games from the starting position.'; return; }
    // family tree, left → right: one box per move with games + your score; click a box to open/close its branch
    const open = this.covOpen ||= new Map(); const key = k => col + '|' + k.sans.join(' ');
    const MIN = root.n >= 10 ? 2 : 1; const all = [];
    const num = k => k.ply % 2 === 0 ? (k.ply / 2 + 1) + '.' : (k.ply / 2 + .5) + '…';
    const box = k => {
      const i = all.push(k) - 1; const sc = Math.round(k.pts / k.n * 100);
      const kids = [...k.kids.values()].filter(x => x.n >= MIN).sort((a, b) => b.n - a.n);
      const isOpen = open.has(key(k)) ? open.get(key(k)) : k.st === 'in';
      const hint = k.st === 'gap' ? '✗ no prep' : k.st === 'left' ? '✗ you left' : '';
      let h = `<div class="ct-node"><div class="ct-box ct-${k.st}" data-ct="${i}" title="${esc(mv(k))} — ${k.n} game${k.n === 1 ? '' : 's'}, you score ${sc}%${hint ? ' · ' + hint : ''}"><b>${num(k)}${esc(k.san)}</b><small>${k.n}·${sc}%</small>${kids.length ? `<i class="ct-tg">${isOpen ? '−' : '+' + kids.length}</i>` : ''}<i class="ct-go" data-cgo="${i}" title="Open in Analyze">↗</i></div>`;
      if (kids.length && isOpen) h += `<div class="ct-kids">${kids.map(box).join('')}</div>`;
      return h + '</div>';
    };
    const mv = k => k.sans.map((s, i) => (i % 2 === 0 ? (i / 2 + 1) + '.' : '') + s).join(' ');
    const firsts = [...root.kids.values()].filter(x => x.n >= MIN).sort((a, b) => b.n - a.n);
    const tree = `<div class="ct-bar small"><button class="small" data-cz="-">−</button><span id="ct-zl">100%</span><button class="small" data-cz="+">+</button><button class="small" data-cz="fit">Fit</button><button class="small" data-cz="all">Expand all</button><button class="small" data-cz="none">Collapse</button><span class="muted">pinch or Ctrl+scroll to zoom</span></div><div class="ct-wrap"><div class="ct-zoom"><div class="ct-node"><div class="ct-box ct-root"><b>${root.n}</b><small>games as ${col === 'w' ? 'White' : 'Black'}</small></div><div class="ct-kids">${firsts.map(box).join('')}</div></div></div></div>`;
    // biggest holes: positions where you or the opponent left your files, most-played first
    const holes = []; const find = n => { for (const k of n.kids.values()) { if (k.st === 'gap' || k.st === 'left') holes.push(k); else if (k.st === 'in') find(k); } }; find(root);
    holes.sort((a, b) => b.n - a.n); const H = holes.slice(0, 6); const hi = H.map(k => all.push(k) - 1);
    let side = `<div class="small" style="margin:8px 0 4px"><span class="cov-k" style="background:#3d6fb6"></span> in your files &nbsp;<span class="cov-k" style="background:#c0392b"></span> opponent played something you have no prep for &nbsp;<span class="cov-k" style="background:#c77d1a"></span> you left your file &nbsp;<span class="cov-k" style="background:#444a57"></span> after that <span class="muted">· click a box to open/close it, ↗ opens it in Analyze</span></div>`;
    side += H.length ? `<b class="small">Biggest holes</b><table class="cov-gaps small">${H.map((k, j) => `<tr class="click" data-cgo="${hi[j]}"><td>${esc(mv(k))}</td><td>${k.n}×</td><td>${Math.round(k.pts / k.n * 100)}%</td><td>${k.st === 'gap' ? '<span style="color:var(--blun)">no prep</span>' : '<span style="color:#e09a3a">you left</span>'}</td></tr>`).join('')}</table>` : '<div class="big-ok small">No holes in your first 10 moves 🎉</div>';
    el.classList.remove('muted');
    const sx = el.querySelector('.ct-wrap')?.scrollLeft || 0;
    el.innerHTML = tree + side; const wrap = el.querySelector('.ct-wrap'), zl = el.querySelector('.ct-zoom');
    // zoom: starts fitted so the whole tree shows (this.covZoom == null = fit); − / + / Fit, Ctrl+scroll or pinch
    const fit = () => { zl.style.zoom = 1; const w = zl.scrollWidth, h = zl.scrollHeight; return Math.max(.3, Math.min(1, (wrap.clientWidth - 12) / w, 496 / h)); };
    const setZ = (z, ax, ay) => {
      z = Math.max(.3, Math.min(1.6, z)); const old = parseFloat(zl.style.zoom) || 1;
      // keep the point under the cursor / fingers (or the middle of the view) where it is
      if (ax == null) { ax = wrap.clientWidth / 2; ay = wrap.clientHeight / 2; }
      const zr = zl.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
      let anchor = null; { const hit = document.elementFromPoint(wr.left + ax, wr.top + ay)?.closest('.ct-box'); if (hit && zl.contains(hit)) { const q = hit.getBoundingClientRect(); anchor = { el: hit, fx: (wr.left + ax - q.left) / q.width, fy: (wr.top + ay - q.top) / q.height }; } } const px = zr.left - wr.left + wrap.scrollLeft, py = zr.top - wr.top + wrap.scrollTop; // inner padding
      const cx = (wrap.scrollLeft + ax - px) / old, cy = (wrap.scrollTop + ay - py) / old;
      zl.style.zoom = z; el.querySelector('#ct-zl').textContent = Math.round(z * 100) + '%';
      wrap.scrollLeft = cx * z + px - ax; wrap.scrollTop = cy * z + py - ay;
      // fine-tune: put the box that was under the cursor back under the cursor
      if (anchor) { const q = anchor.el.getBoundingClientRect(); wrap.scrollLeft += q.left + q.width * anchor.fx - (wr.left + ax); wrap.scrollTop += q.top + q.height * anchor.fy - (wr.top + ay); }
      return z; };
    { const z0 = this.covZoom ?? fit(); zl.style.zoom = z0; el.querySelector('#ct-zl').textContent = Math.round(z0 * 100) + '%'; } wrap.scrollLeft = sx;
    $$('[data-cz]', el).forEach(b => b.onclick = () => {
      const c = b.dataset.cz, cur = parseFloat(zl.style.zoom) || 1;
      if (c === '+') this.covZoom = setZ(cur * 1.2); else if (c === '-') this.covZoom = setZ(cur / 1.2); else if (c === 'fit') { this.covZoom = null; const f = fit(); zl.style.zoom = f; el.querySelector('#ct-zl').textContent = Math.round(f * 100) + '%'; wrap.scrollLeft = wrap.scrollTop = 0; }
      else { const walk = n => { for (const k of n.kids.values()) if (k.n >= MIN) { if (k.kids.size) open.set(key(k), c === 'all'); walk(k); } }; walk(root); this.covZoom = null; this.renderCov(games); }
    });
    wrap.onwheel = e => { if (!e.ctrlKey) return; e.preventDefault(); const r = wrap.getBoundingClientRect(); this.covZoom = setZ((parseFloat(zl.style.zoom) || 1) * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); };
    let pinch = null; const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    wrap.ontouchstart = e => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z: parseFloat(zl.style.zoom) || 1 }; };
    wrap.ontouchmove = e => { if (pinch && e.touches.length === 2) { e.preventDefault(); const r = wrap.getBoundingClientRect(), t = e.touches; this.covZoom = setZ(pinch.z * dist(t) / pinch.d, (t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top); } };
    wrap.ontouchend = () => { pinch = null; };
    const go = k => { Ana.loadMoves(START, k.ucis, null, col); Ana.nodeId = mainEnd(Ana.tree, 'root'); switchView('ana'); }; // open at the clicked move, not move 1
    $$('[data-ct]', el).forEach(b => b.onclick = e => {
      if (e.target.closest('.ct-go')) return;
      const k = all[+b.dataset.ct]; if (![...k.kids.values()].some(x => x.n >= MIN)) { go(k); return; }
      const cur = open.has(key(k)) ? open.get(key(k)) : k.st === 'in'; open.set(key(k), !cur); this.renderCov(games);
    });
    $$('[data-cgo]', el).forEach(b => b.onclick = e => { e.stopPropagation(); go(all[+b.dataset.cgo]); });
  },
  toggleSave(id) {
    const sg = Store.data.savedGames ||= [];
    const i = sg.findIndex(x => x.id === id);
    if (i >= 0) { sg.splice(i, 1); toast('Removed from saved games'); }
    else { const g = Store.data.games.find(x => x.id === id); if (g) { sg.push({ ...g }); toast('Saved ⭐'); } }
    Store.save(); this.render();
  },
  render() {
    const q = ($('#gm-q')?.value || '').trim().toLowerCase();
    let games = filteredGames(true);
    if (q) games = games.filter(g => (this.oppName(g) || '').toLowerCase().includes(q));
    { const F = Store.S.gmF || {}; const o = (F.o || '').trim().toLowerCase(), d1 = NaN, d2 = NaN;
      if (F.c) games = games.filter(g => g.my === F.c); if (F.r) games = games.filter(g => g.res === F.r);
      if (o) games = games.filter(g => (g.opening || '').toLowerCase().includes(o));
      if (!isNaN(d1)) games = games.filter(g => g.end >= d1); if (!isNaN(d2)) games = games.filter(g => g.end < d2 + DAY); }
    const qr = $('#gm-qres');
    if (qr) {
      if (q && games.length) { const W = games.filter(g => g.res === 'W').length, D = games.filter(g => g.res === 'D').length, L = games.filter(g => g.res === 'L').length; qr.textContent = `vs “${$('#gm-q').value.trim()}”: ${games.length} game${games.length === 1 ? '' : 's'} · ${W}W / ${D}D / ${L}L`; }
      else if (q) qr.textContent = `No games against “${$('#gm-q').value.trim()}” in your loaded history.`;
      else qr.textContent = '';
    }
    // stats
    // one row per OPENING + color (e.g. all your Black "Caro Kann Defense" games together); ▸ opens its
    // variations ("Caro Kann Defense: Advance", "…: Classical", …)
    const groups = new Map();
    for (const g of games) {
      const { base, fam } = openingGroup(g.opening); const k = g.my + '|' + base;
      if (!groups.has(k)) groups.set(k, { my: g.my, name: base, n: 0, W: 0, D: 0, L: 0, vars: new Map(), g }); const x = groups.get(k); x.n++; x[g.res]++;
      const v = x.vars.get(fam) || { name: fam, n: 0, W: 0, D: 0, L: 0, g }; v.n++; v[g.res]++; x.vars.set(fam, v);
    }
    const gs = [...groups.values()].sort((a, b) => b.n - a.n);
    this.open ||= new Set();
    if (!games.length) $('#gm-stats').innerHTML = 'No games loaded yet.';
    else {
      let h = '<div style="max-height:300px;overflow:auto"><table><tr><th>As</th><th>Opening</th><th>Games</th><th>W / D / L</th><th>Score</th></tr>';
      const oa = this._oa = []; // games whose opening the 🔍 buttons open in Analysis
      const row = (x, k, sub, nvars) => { const sc = Math.round((x.W + x.D / 2) / x.n * 100); const vb = x.g ? ` <button class="small" data-goa="${oa.push(x.g) - 1}" title="See this opening in Analysis">🔍</button>` : '';
        return `<tr class="click ${sub ? 'subrow' : ''}" data-k="${esc(k)}"><td>${sub ? '' : `<span class="pill ${x.my}">${x.my === 'w' ? 'W' : 'B'}</span>`}</td><td>${sub ? '<span class="muted">↳ </span>' + esc(x.name) : `${nvars > 1 ? `<span class="tw" data-tw="${esc(k)}">${this.open.has(k) ? '▾' : '▸'}</span> ` : ''}<b>${esc(x.name)}</b>${nvars > 1 ? ` <span class="muted small">${nvars} variations</span>` : ''}`}${vb}</td><td>${x.n}</td>
          <td><div class="wdb" style="max-width:180px"><div class="w" style="width:${x.W / x.n * 100}%;background:var(--good)">${x.W}</div><div class="d" style="width:${x.D / x.n * 100}%">${x.D || ''}</div><div class="b" style="width:${x.L / x.n * 100}%;background:var(--blun);color:#111">${x.L || ''}</div></div></td><td style="color:${sc >= 55 ? 'var(--good)' : sc < 45 ? 'var(--blun)' : 'inherit'}">${sc}%</td></tr>`; };
      for (const x of gs.slice(0, 60)) {
        const k = 'O|' + x.my + '|' + x.name; h += row(x, k, false, x.vars.size);
        if (this.open.has(k)) for (const v of [...x.vars.values()].sort((a, b) => b.n - a.n)) h += row({ ...v, my: x.my }, 'F|' + x.my + '|' + v.name, true);
      }
      $('#gm-stats').innerHTML = h + '</table></div>';
      $$('#gm-stats [data-tw]').forEach(t => t.onclick = e => { e.stopPropagation(); const k = t.dataset.tw; this.open.has(k) ? this.open.delete(k) : this.open.add(k); this.render(); });
      $$('#gm-stats [data-goa]').forEach(b => b.onclick = e => { e.stopPropagation(); const g = this._oa[+b.dataset.goa]; let m = null; try { m = ecoOf(g)?.m; } catch (x) { } if (!m?.length) { try { m = fullGame(g).sans.slice(0, 12); } catch (x) { } } if (m?.length) openInAnalysis(m, g.my); });
      $$('#gm-stats tr.click').forEach(tr => tr.onclick = () => { this.filter = tr.dataset.k; this.render(); });
    }
    if (this.filter) { const [t, my, ...rest] = this.filter.split('|'); const nm = rest.join('|'); games = games.filter(g => g.my === my && (t === 'O' ? openingGroup(g.opening).base === nm : t === 'F' ? openingGroup(g.opening).fam === nm : g.opening === nm)); }
    $('#gm-clr').style.display = this.filter ? '' : 'none';
    const savedIds = new Set((Store.data.savedGames || []).map(x => x.id));
    const list = $('#gm-list');
    if (!games.length) { list.innerHTML = '<div class="small muted">Nothing here yet.</div>'; return; }
    const lk = q + '|' + games.length; if (this._lk !== lk) { this._lk = lk; this.listN = 50; } const shown = games.slice(0, this.listN || 50);
    let h = `<div style="max-height:520px;overflow:auto"><table><tr><th>Date</th><th>Opponent</th><th>Res</th><th>Opening</th><th>vs your repertoire</th><th></th></tr>`;
    for (const g of shown) {
      const p = this.prepOf(g); const opp = g.my === 'w' ? `${g.black} (${g.br || '?'})` : `${g.white} (${g.wr || '?'})`;
      const pc = { full: 'var(--good)', end: 'var(--ok)', dev: 'var(--mist)', opp: 'var(--inacc)', nofile: 'var(--muted)' }[p.status] || 'var(--muted)';
      h += `<tr><td class="small">${g.end ? new Date(g.end).toLocaleDateString() : ''}</td><td><span class="pill ${g.my}">${g.my === 'w' ? 'W' : 'B'}</span> ${esc(opp)}${isBanned(g) ? ' <span class="small" style="color:var(--blun)" title="This account was closed by Chess.com for fair play. The game is left out of Insights, Weak spots and training.">🚫 banned</span>' : ''}</td>
        <td style="font-weight:700;color:${g.res === 'W' ? 'var(--good)' : g.res === 'L' ? 'var(--blun)' : 'var(--muted)'}">${g.res}</td><td class="small" title="${esc(g.opening)}">${esc(openingFamily(g.opening).fam)}</td>
        <td class="small" style="color:${pc}">${p.title}</td>
        <td style="white-space:nowrap"><button class="small" data-save="${esc(g.id)}" title="Save this game">${savedIds.has(g.id) ? '★' : '☆'}</button> <button class="small" data-open="${esc(g.id)}">Open</button> <button class="small primary" data-rev="${esc(g.id)}">📊 Game Review</button> <button class="small" data-copy="${esc(g.id)}" title="Copy PGN">📋</button></td></tr>`;
    }
    list.innerHTML = h + '</table></div>' + (games.length > shown.length ? `<div class="row small muted" style="margin-top:6px">Showing ${shown.length} of ${games.length}. <button class="small" id="gm-more">Show 50 more</button></div>` : '');
    $('#gm-more') && ($('#gm-more').onclick = () => { this.listN = (this.listN || 50) + 50; this.render(); });
    const open = (id, rev) => {
      const g = Store.data.games.find(x => x.id === id); if (!g) return;
      try { Ana.loadPgn(g.pgn, g.my); } catch (e) { toast('Could not read this game'); return; }
      const p = this.prepOf(g); if (p.ply != null) { let nid = 'root'; for (let i = 0; i < p.ply; i++) nid = Ana.tree.nodes[nid].children[0] || nid; Ana.nodeId = nid; }
      switchView('ana');
      const sg = (Store.data.savedGames || []).find(x => x.id === id);
      let restored = false;
      if (sg) { Ana.savedGameId = sg.id; if (!rev) restored = Ana.restoreSavedReview(sg); }
      if (!restored) Ana.prep();
      if (rev) Ana.review({ auto: true, depth: 18 });
    };
    $$('[data-open]', list).forEach(b => b.onclick = () => open(b.dataset.open, false));
    $$('[data-rev]', list).forEach(b => b.onclick = () => open(b.dataset.rev, true));
    const copyG = id => { const g = Store.data.games.find(x => x.id === id) || (Store.data.savedGames || []).find(x => x.id === id); if (g) copyText(g.pgn); };
    $$('[data-copy]', list).forEach(b => b.onclick = () => copyG(b.dataset.copy));
    $$('[data-save]', list).forEach(b => b.onclick = () => this.toggleSave(b.dataset.save));
    // saved games list (own section, opens the same way as the main list)
    const sv = $('#gm-saved');
    if (sv) {
      const sg = Store.data.savedGames || [];
      if (!sg.length) sv.innerHTML = 'No saved games yet.';
      else {
        let sh = `<div><table><tr><th>Date</th><th>Opponent</th><th>Res</th><th>Opening</th><th></th></tr>`;
        for (const g of sg) {
          sh += `<tr><td class="small">${g.end ? new Date(g.end).toLocaleDateString() : ''}</td><td><span class="pill ${g.my}">${g.my === 'w' ? 'W' : 'B'}</span> ${esc(this.oppName(g))}</td>
          <td style="font-weight:700">${g.res}</td><td class="small">${esc(openingFamily(g.opening).fam)}${g.review ? `<br><span class="small muted">📊 Reviewed ${new Date(g.review.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>` : ''}</td>
          <td style="white-space:nowrap"><button class="small" data-sopen="${esc(g.id)}">Open</button> <button class="small primary" data-srev="${esc(g.id)}">📊 Game Review</button> <button class="small" data-copy="${esc(g.id)}" title="Copy PGN">📋</button> <button class="small" data-unsave="${esc(g.id)}">Remove</button></td></tr>`;
        }
        sv.innerHTML = sh + '</table></div>';
        $$('[data-copy]', sv).forEach(b => b.onclick = () => copyG(b.dataset.copy));
        $$('[data-sopen]', sv).forEach(b => b.onclick = () => { const g = (Store.data.savedGames || []).find(x => x.id === b.dataset.sopen); if (!g) return; try { Ana.loadPgn(g.pgn, g.my); } catch (e) { toast('Could not read this game'); return; } switchView('ana'); Ana.savedGameId = g.id; if (!Ana.restoreSavedReview(g)) Ana.prep(); });
        $$('[data-srev]', sv).forEach(b => b.onclick = () => { const g = (Store.data.savedGames || []).find(x => x.id === b.dataset.srev); if (!g) return; try { Ana.loadPgn(g.pgn, g.my); } catch (e) { toast('Could not read this game'); return; } Ana.savedGameId = g.id; switchView('ana'); Ana.prep(); Ana.review({ auto: true, depth: 18 }); });
        $$('[data-unsave]', sv).forEach(b => b.onclick = () => this.toggleSave(b.dataset.unsave));
      }
    }
  },
  onShow() { this.render(); this.tab(this.cur || Store.S.gmTab || 'games', true); }, onHide() { if (this.cur === 'ins') Insights.onHide(); },
};
// umbrella name for grouping: "Sicilian Defense: Accelerated Dragon" for every Accelerated Dragon line
// grouping for "Your openings": the opening (base) + its variation (fam); "Closed Sicilian Defense: X" is
// filed under Sicilian Defense as "Sicilian Defense: Closed X"
function openingGroup(name) {
  const of = openingFamily(name); const m = /^Closed (\S+ Defense)$/.exec(of.base);
  return m ? { base: m[1], fam: m[1] + ': Closed' + (of.sub ? ' ' + of.sub : '') } : { base: of.base, fam: of.fam };
}
function openingFamily(name) {
  const fix = w => ({ Kings: "King's", Queens: "Queen's", Bishops: "Bishop's", Petrovs: "Petrov's", Alekhines: "Alekhine's", Birds: "Bird's", Owens: "Owen's", Larsens: "Larsen's" }[w] || w);
  const words = (name || '').split(' ').filter(Boolean).map(fix);
  if (!words.length || /^ECO$|^Unknown$/.test(words[0])) return { fam: name || 'Unknown opening', base: name || 'Unknown opening', sub: '' };
  let b = words.findIndex(w => /^(Defense|Opening|Game|Gambit|Countergambit|System|Attack)$/.test(w));
  if (b < 0) b = Math.min(2, words.length - 1);
  if (/^(Declined|Accepted|Refused)$/.test(words[b + 1] || '')) b++;
  const base = words.slice(0, b + 1).join(' ');
  const sub = []; for (const w of words.slice(b + 1)) { if (/^(Variation|Line|Defense|Opening|Game|Gambit|Countergambit|System|Attack|Formation|Setup|Main|with|Deferred)$/.test(w) || /\d/.test(w) || sub.length >= 2) break; sub.push(w); }
  return { fam: base + (sub.length ? ': ' + sub.join(' ') : ''), base, sub: sub.join(' ') };
}
function openingName(ecoUrl, pgn) {
  let slug = (ecoUrl.split('/openings/')[1] || '').split('?')[0];
  if (!slug) { const eco = (pgn.match(/\[ECO "([^"]*)"/) || [])[1]; return eco ? 'ECO ' + eco : 'Unknown opening'; }
  const parts = slug.split('-'); const out = [];
  for (const p of parts) { if (/^\d+\.+/.test(p) || /^\d+$/.test(p)) break; out.push(p); }
  let name = out.join(' ').replace(/\s+/g, ' ').trim();
  // keep it to the main opening + first variation level
  const words = name.split(' ');
  return words.slice(0, 6).join(' ') || 'Unknown opening';
}

// ===================================================================
// Library: starter files + Lichess studies (community)
// ===================================================================
const Library = {
  init() {
    const v = $('#v-lib');
    v.innerHTML = `<div class="side" style="max-width:1150px;flex:1 1 100%">
      <div class="card"><h3>🤖 AI repertoire builder</h3><div class="row"><div class="small" style="flex:1">Choose any opening — the app builds a complete, editable file from the Lichess database, Stockfish 18 and your own Chess.com games (the replies you actually face, your usual moves, your weak habits).</div><button class="primary" id="lib-build">Build a repertoire</button></div></div>
      <div class="card"><h3>📚 My repertoire <span class="sp"></span><span class="small muted" style="text-transform:none;letter-spacing:0"><span class="mystar">★</span> = made by you</span></h3><div id="lib-mine"></div></div>
      <div class="card"><h3>⭐ Featured repertoire <span class="sp"></span><button class="small primary" id="lib-addall">+ Add all</button></h3><div class="small muted" style="margin:-4px 0 8px">The site's own opening files — yours are at the top, the rest are below to add.</div><div id="lib-feat"></div></div>
      <div class="card"><h3>Starter repertoires <span class="sp"></span><span class="small muted" style="text-transform:none;letter-spacing:0">checked move-by-move with Stockfish 18 · add one, then edit it freely</span></h3><div id="lib-grid"></div></div>
      <div class="card"><h3>Community files — Lichess studies</h3>
        <div class="small muted" style="margin-bottom:8px">Lichess studies are the public library: thousands of players share opening repertoires there. Import any study as a file, and publish your own files as studies for others.</div>
        <div class="row"><input type="text" id="lib-url" placeholder="Paste a Lichess study link, e.g. https://lichess.org/study/AbCdEfGh" style="flex:1;min-width:260px"><button class="primary" id="lib-imp">Import study</button></div>
        <div class="row" style="margin-top:8px"><input type="text" id="lib-q" placeholder="Search studies, e.g. Caro-Kann repertoire" style="flex:1;min-width:200px"><a id="lib-search" class="small" href="https://lichess.org/study/search" target="_blank" rel="noopener"><button>Search on Lichess ↗</button></a>
          <input type="text" id="lib-user" placeholder="…or a Lichess username" style="width:200px"><button id="lib-ustud">Show their studies</button></div>
        <div id="lib-studies" style="margin-top:8px"></div>
      </div>
      <div class="card"><h3>Share your files</h3>
        <div class="row"><select id="lib-pf" style="min-width:220px"></select>
          <input type="text" id="lib-purl" placeholder="Your Lichess study link (create one first)" style="flex:1;min-width:240px"><button class="primary" id="lib-pub">Publish to study</button></div>
        <div class="small muted" style="margin-top:6px">To publish: on Lichess go to <a href="https://lichess.org/study" target="_blank" rel="noopener">lichess.org/study</a> → <b>Create a study</b> → set Visibility to <b>Public</b>, then paste its link here. Each file becomes a chapter (notes and variations included). Your Lichess token needs the Study permissions (see Settings). Anyone can then import it with the link.</div>
        <div class="row" style="margin-top:10px"><button class="small" id="lib-copy">Copy file as PGN</button><button class="small" id="lib-dl">Download .pgn</button><button class="small" id="lib-newpgn">Import PGN as a new file</button></div>
        <div id="lib-pubres" style="margin-top:8px"></div>
      </div>
    </div>`;
    $('#lib-imp').onclick = () => this.importStudy($('#lib-url').value);
    $('#lib-build').onclick = () => Builder.open();
    $('#lib-addall').onclick = () => { let n = 0; FEATURED.forEach((F0, i) => { if (!Store.data.files.some(f => f.featId === i) && !Store.data.files.some(f => f.name === F0.name && f.color === F0.color)) { this.addFeatured(i, false); n++; } }); Store.save(); this.onShow(); toast(n ? `Added ${n} file${n > 1 ? 's' : ''}` : 'You already have them all'); };
    $('#lib-q').oninput = e => { $('#lib-search').href = 'https://lichess.org/study/search?q=' + encodeURIComponent(e.target.value.trim()); };
    $('#lib-ustud').onclick = () => this.userStudies($('#lib-user').value.trim());
    $('#lib-pub').onclick = () => this.publish();
    $('#lib-copy').onclick = () => { const f = this.pubFile(); if (f) copyText(treeToPgn(f.tree, { Event: f.name })); };
    $('#lib-dl').onclick = () => { const f = this.pubFile(); if (f) download(f.name.replace(/[^\w\- ]+/g, '') + '.pgn', treeToPgn(f.tree, { Event: f.name })); };
    $('#lib-newpgn').onclick = () => this.newFromPgn();
  },
  pubFile() { const f = Store.data.files.find(x => x.id === $('#lib-pf').value); if (!f) toast('Create or add a file first'); return f; },
  onShow() {
    // already-added files first, ones you can still add below — never the same file twice
    const featCard = (F0, i, have) => {
      const t = featuredTree(F0); const lines = allLines(t.tree, t.startId || 'root').length; const st = t.startId ? sanLine(t.tree, pathTo(t.tree, t.startId).slice(1)) : '';
      const f = have ? Store.data.files.find(x => x.featId === i || (x.name === F0.name && x.color === F0.color)) : null;
      const ds = f ? drillStats(f) : null;
      return `<div class="libcard">${libThumb(keyFen(t.tree, t.startId), F0.color)}<div class="row"><span class="nm">${esc(F0.name)}</span><span class="sp"></span><span class="libtag feat">Featured</span></div>
        <div class="row small"><span class="pill ${F0.color}">${F0.color === 'w' ? 'White' : 'Black'}</span>${st ? '<span class="muted">after ' + esc(st) + '</span>' : ''}</div>
        ${F0.desc ? `<div class="small libdesc">${esc(F0.desc)}</div>` : '<div style="flex:1"></div>'}
        ${ds ? libProg(ds) : `<div class="small muted">${lines} lines</div>`}
        <button class="primary libgo" data-learn-feat="${i}">▶ Start learning</button>
        <div class="row">${have ? `<button class="small" data-open-feat="${i}">Open</button>` : `<button class="small" data-feat="${i}">+ Add to my files</button>`}</div></div>`;
    };
    const feat = FEATURED.map((F0, i) => ({ F0, i, have: Store.data.files.some(f => f.featId === i || (f.name === F0.name && f.color === F0.color)) }));
    const sec = (items, title) => items.length ? `<div class="dr-gl small muted">${title}</div><div class="libgrid">${items.map(x => featCard(x.F0, x.i, x.have)).join('')}</div>` : '';
    const featLeft = feat.filter(x => !x.have);
    $('#lib-feat').innerHTML = featLeft.length ? sec(featLeft, 'Add to your files') : '<div class="small muted libempty">Nothing left here — you already have every featured file ✓</div>';
    $('#lib-addall').style.display = featLeft.length > 1 ? '' : 'none';
    $$('[data-feat]', $('#lib-feat')).forEach(b => b.onclick = () => { this.addFeatured(+b.dataset.feat, true); });
    $$('[data-open-feat]', $('#lib-feat')).forEach(b => b.onclick = () => { const f = Store.data.files.find(x => x.featId === +b.dataset.openFeat) || Store.data.files.find(x => x.name === FEATURED[+b.dataset.openFeat].name && x.color === FEATURED[+b.dataset.openFeat].color); if (!f) return; Rep.fileId = f.id; Rep.nodeId = fileStart(f); switchView('rep'); Rep.renderAll(); });
    $$('[data-learn-feat]', $('#lib-feat')).forEach(b => b.onclick = () => this.learnFeatured(+b.dataset.learnFeat));
    const libCard = (L, have) => { const f = have ? Store.data.files.find(x => x.libId === L.id || (x.name === L.name && x.color === L.color)) : null;
      const ds = f ? drillStats(f) : null;
      const lt = libTree(L);
      return `<div class="libcard">${libThumb(keyFen(lt.tree, lt.startId), L.color)}<div class="row"><span class="nm">${esc(L.name)}</span><span class="sp"></span><span class="libtag star">Starter</span></div>
        <div class="row small"><span class="pill ${L.color}">${L.color === 'w' ? 'White' : 'Black'}</span><span class="muted">after ${esc(L.start)}</span></div>
        <div class="small libdesc">${esc(L.desc)}</div>
        ${ds ? libProg(ds) : `<div class="small muted">${allLines(lt.tree, lt.startId || 'root').length} lines</div>`}
        <button class="primary libgo" data-learn-lib="${L.id}">▶ Start learning</button>
        <div class="row">${have ? `<button class="small" data-open-lib="${L.id}">Open</button>` : `<button class="small" data-add="${L.id}">+ Add to my files</button>`}</div></div>`; };
    const libs = LIBRARY.map(L => ({ L, have: Store.data.files.some(f => f.libId === L.id || (f.name === L.name && f.color === L.color)) }));
    const secL = (items, title) => items.length ? `<div class="dr-gl small muted">${title}</div><div class="libgrid">${items.map(x => libCard(x.L, x.have)).join('')}</div>` : '';
    const libLeft = libs.filter(x => !x.have);
    $('#lib-grid').innerHTML = libLeft.length ? secL(libLeft, 'Add to your files') : '<div class="small muted libempty">Nothing left here — you already have every starter file ✓</div>';
    this.renderMine();
    $$('[data-add]', $('#lib-grid')).forEach(b => b.onclick = () => this.addStarter(b.dataset.add));
    $$('[data-open-lib]', $('#lib-grid')).forEach(b => b.onclick = () => { const f = Store.data.files.find(x => x.libId === b.dataset.openLib) || Store.data.files.find(x => x.name === (LIBRARY.find(y => y.id === b.dataset.openLib) || {}).name && x.color === (LIBRARY.find(y => y.id === b.dataset.openLib) || {}).color); if (!f) return; Rep.fileId = f.id; Rep.nodeId = fileStart(f); switchView('rep'); Rep.renderAll(); });
    $$('[data-learn-lib]', $('#lib-grid')).forEach(b => b.onclick = () => this.learnStarter(b.dataset.learnLib));
    $('#lib-pf').innerHTML = Store.data.files.map(f => `<option value="${f.id}">${esc(f.name)} (${f.color === 'w' ? 'White' : 'Black'})</option>`).join('') || '<option value="">— no files yet —</option>';
  },
  // every file in YOUR repertoire (White first, then Black); a green ★ marks the ones you made yourself
  // (not added from Featured / Starter repertoires / a Lichess study). Files from the AI builder count as yours.
  renderMine() {
    const F = Store.data.files; const el = $('#lib-mine'); if (!el) return;
    if (!F.length) { el.innerHTML = '<div class="small muted libempty">No files yet — add some below, or create your own in Repertoire.</div>'; return; }
    // the site's creator (Chess.com: SITE_OWNER) made every featured file, so those are starred for her too
    const owner = (Store.S.chesscomUser || '').toLowerCase() === SITE_OWNER;
    const isFeat = f => f.featId != null || FEATURED.some(F0 => F0.name === f.name && F0.color === f.color);
    const mine = f => (f.featId == null && !f.libId && !f.src) || (owner && isFeat(f));
    const card = f => { const ds = drillStats(f);
      return `<div class="libcard${mine(f) ? ' own' : ''}${f.rest ? ' resting' : ''}">${libThumb(keyFen(f.tree, f.startId), f.color)}<div class="row"><span class="nm">${esc(f.name)}</span><span class="sp"></span>${mine(f) ? '<span class="libtag mine">⭐ Mine</span>' : isFeat(f) ? '<span class="libtag feat">Featured</span>' : f.libId ? '<span class="libtag star">Starter</span>' : '<span class="libtag">Imported</span>'}</div>
        <div class="row small"><span class="pill ${f.color}">${f.color === 'w' ? 'White' : 'Black'}</span></div>
        ${f.desc ? `<div class="small libdesc">${esc(f.desc)}</div>` : '<div style="flex:1"></div>'}
        ${libProg(ds)}
        ${f.rest ? `<div class="small rest-note">💤 Resting since ${new Date(f.rest).toLocaleDateString()} — left out of drills and prep checks</div>` : ''}
        <button class="primary libgo" data-drill-mine="${f.id}">▶ Start learning</button>
        <div class="row"><button class="small" data-open-mine="${f.id}">Open</button><span class="sp"></span><button class="small rest-btn${f.rest ? ' on' : ''}" data-rest="${f.id}" title="${f.rest ? 'Wake it up: back in your drills, reviews pick up where they were' : 'Rest this file: keep it, but leave it out of drills and prep checks for now (e.g. while you focus on another opening). Reviews are frozen until you wake it.'}">${f.rest ? '⏰ Wake up' : '💤 Rest'}</button></div></div>`; };
    const grp = (c, t) => { const xs = F.filter(f => f.color === c); return xs.length ? `<div class="dr-gl small muted">${t} · ${xs.length}</div><div class="libgrid">${xs.map(card).join('')}</div>` : ''; };
    el.innerHTML = grp('w', '♔ White') + grp('b', '♚ Black');
    $$('[data-rest]', el).forEach(b => b.onclick = () => { const f = F.find(x => x.id === b.dataset.rest); if (!f) return; setRest(f, !f.rest); toast(f.rest ? `💤 ${f.name} is resting — left out of drills` : `⏰ ${f.name} is back in your drills`); this.renderMine(); });
    $$('[data-open-mine]', el).forEach(b => b.onclick = () => { const f = F.find(x => x.id === b.dataset.openMine); if (!f) return; Rep.fileId = f.id; Rep.nodeId = fileStart(f); switchView('rep'); Rep.renderAll(); });
    $$('[data-drill-mine]', el).forEach(b => b.onclick = () => { Drill.sel = 'file:' + b.dataset.drillMine; Drill.stop(); Drill.f = null; switchView('drill'); });
  },
  onHide() { },
  addFeatured(i, open) {
    const F0 = FEATURED[i]; const t = featuredTree(F0);
    const f = { id: uid(), name: F0.name, color: F0.color, desc: F0.desc, created: Date.now(), tree: t.tree, featId: i };
    if (t.startId) f.startId = t.startId;
    f.featSig = fileSig(f); f.featAutoV = FEAT_AUTO_V;
    Store.data.files.push(f);
    if (open) { Store.save(); Rep.fileId = f.id; Rep.nodeId = fileStart(f); switchView('rep'); Rep.renderAll(); toast(`Added "${F0.name}"`); }
    return f;
  },
  learnFeatured(i) { let f = Store.data.files.find(x => x.featId === i) || Store.data.files.find(x => x.name === FEATURED[i].name && x.color === FEATURED[i].color); if (!f) { f = this.addFeatured(i, false); Store.save(); } this.startLearn(f); },
  learnStarter(id) { const L = LIBRARY.find(x => x.id === id); let f = Store.data.files.find(x => x.libId === id) || (L && Store.data.files.find(x => x.name === L.name && x.color === L.color)); if (!f) f = this.addStarter(id, true); this.startLearn(f); },
  startLearn(f) {
    Drill.mode = 'learn'; const r = document.querySelector('input[name=drm][value=learn]'); if (r) r.checked = true;
    Drill.selectFile(f.id); switchView('drill'); Drill.start(); toast(`Learning ${f.name} — the move is shown first, in small chunks`);
  },
  addStarter(id, quiet) {
    const L = LIBRARY.find(x => x.id === id);
    const f = { id: uid(), name: L.name, color: L.color, desc: L.desc, created: Date.now(), tree: newTree(), libId: id };
    importPgnIntoTree(f.tree, L.pgn, 'root', true); applyLibAuto(f.tree, L); f.libAutoV = 2;
    f.startId = followMoves(f.tree, L.start);
    Store.data.files.push(f); Store.save();
    if (quiet) return f;
    Rep.fileId = f.id; Rep.nodeId = fileStart(f); switchView('rep'); Rep.renderAll();
    toast(`Added "${L.name}" — ${drillStats(f).lines} lines`);
  },
  parseStudy(u) { const m = (u || '').trim().match(/study\/([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?/) || (u || '').trim().match(/^([A-Za-z0-9]{8})$/); return m ? { id: m[1], chap: m[2] || null } : null; },
  auth() { const t = Store.S.lichessToken; return t ? { Authorization: 'Bearer ' + t.trim() } : {}; },
  async importStudy(url, presetName) {
    const p = this.parseStudy(url); if (!p) { toast('That doesn\'t look like a Lichess study link'); return; }
    toast('Downloading study…');
    let text;
    try {
      const r = await fetch(`https://lichess.org/api/study/${p.id}${p.chap ? '/' + p.chap : ''}.pgn?clocks=false&orientation=true`, { headers: this.auth() });
      if (r.status === 404 || r.status === 403 || r.status === 401) throw new Error('Study not found — it may be private. Public studies work without a token; private ones need your token with Study permissions.');
      if (r.status === 429) throw new Error('Lichess rate limit — wait a minute and try again.');
      if (!r.ok) throw new Error('Lichess returned ' + r.status);
      text = await r.text();
    } catch (e) { modal('Could not import', `<p>${esc(e.message === 'Failed to fetch' ? 'Could not reach Lichess (offline or blocked).' : e.message)}</p>`); return; }
    const games = text.split(/\n\s*\n(?=\[Event )/).map(s => s.trim()).filter(Boolean);
    const chaps = games.map(g => { const H = {}; for (const m of g.matchAll(/\[(\w+) "([^"]*)"\]/g)) H[m[1]] = m[2]; return { pgn: g, H, name: H.ChapterName || H.Event || 'Chapter', ok: !H.FEN || fenKey(H.FEN) === fenKey(START) }; });
    if (!chaps.length) { toast('Study is empty'); return; }
    const H0 = chaps[0].H; const study = presetName || H0.StudyName || (H0.Event || '').split(':')[0] || 'Lichess study';
    const orient = (H0.Orientation || 'white').toLowerCase() === 'black' ? 'b' : 'w';
    const bad = chaps.filter(c => !c.ok).length;
    const r = await modal('Import Lichess study', `
      <p><b>${esc(study)}</b> — ${chaps.length} chapter${chaps.length > 1 ? 's' : ''}${bad ? ` <span class="muted">(${bad} start from a custom position and will be skipped)</span>` : ''}</p>
      <div class="small muted" style="max-height:120px;overflow:auto">${chaps.map(c => (c.ok ? '• ' : '✕ ') + esc(c.name)).join('<br>')}</div>
      <label>File name</label><input type="text" id="is-name" value="${esc(study)}">
      <label>I play this as</label><select id="is-color"><option value="w" ${orient === 'w' ? 'selected' : ''}>White</option><option value="b" ${orient === 'b' ? 'selected' : ''}>Black</option></select>
      <label>How to import</label><select id="is-mode"><option value="merge">Merge all chapters into one file</option><option value="each">One file per chapter</option></select>`,
      [{ label: 'Cancel', value: null }, { label: 'Import', cls: 'primary', value: 'ok', onClick: box => { box._v = { name: $('#is-name', box).value.trim() || study, color: $('#is-color', box).value, mode: $('#is-mode', box).value }; } }]);
    if (r !== 'ok') return;
    const v = $('#modal-box')._v; const src = `https://lichess.org/study/${p.id}`;
    const ok = chaps.filter(c => c.ok); let made = [];
    const mk = name => ({ id: uid(), name, color: v.color, desc: 'Imported from ' + src, created: Date.now(), tree: newTree(), src });
    if (v.mode === 'merge') { const f = mk(v.name); for (const c of ok) importPgnIntoTree(f.tree, c.pgn, 'root', true); made.push(f); }
    else for (const c of ok) { const f = mk(v.name + ' — ' + c.name); importPgnIntoTree(f.tree, c.pgn, 'root', true); made.push(f); }
    for (const f of made) { const st = mainStartGuess(f); if (st) f.startId = st; }
    made = made.filter(f => countNodes(f.tree));
    if (!made.length) { toast('No usable moves in that study'); return; }
    Store.data.files.push(...made); Store.save();
    Rep.fileId = made[0].id; Rep.nodeId = fileStart(made[0]); switchView('rep'); Rep.renderAll();
    toast(`Imported ${made.length} file${made.length > 1 ? 's' : ''} from Lichess`);
  },
  async userStudies(user) {
    const el = $('#lib-studies'); if (!user) { toast('Enter a Lichess username'); return; }
    el.innerHTML = '<span class="spin"></span> Loading…';
    try {
      const r = await fetch(`https://lichess.org/api/study/by/${encodeURIComponent(user)}`, { headers: this.auth() });
      if (!r.ok) throw new Error(r.status === 404 ? 'User not found' : 'Lichess returned ' + r.status);
      const list = (await r.text()).split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
      if (!list.length) { el.innerHTML = '<span class="small muted">No public studies.</span>'; return; }
      el.innerHTML = `<div style="max-height:300px;overflow:auto"><table><tr><th>Study</th><th>Updated</th><th></th></tr>${list.map(s => `<tr><td>${esc(s.name)}</td><td class="small muted">${s.updatedAt ? new Date(s.updatedAt).toLocaleDateString() : ''}</td>
        <td style="white-space:nowrap"><a href="https://lichess.org/study/${esc(s.id)}" target="_blank" rel="noopener" class="small">view ↗</a> <button class="small" data-sid="${esc(s.id)}" data-nm="${esc(s.name)}">Import</button></td></tr>`).join('')}</table></div>`;
      $$('[data-sid]', el).forEach(b => b.onclick = () => this.importStudy(b.dataset.sid, b.dataset.nm));
    } catch (e) { el.innerHTML = `<span class="small" style="color:var(--blun)">${esc(e.message === 'Failed to fetch' ? 'Could not reach Lichess.' : e.message)}</span>`; }
  },
  async publish() {
    const f = this.pubFile(); if (!f) return;
    const p = this.parseStudy($('#lib-purl').value); if (!p) { toast('Paste the link of a study you own'); return; }
    if (!Store.S.lichessToken) { toast('Add your Lichess token in Settings first'); openSettings(); return; }
    const out = $('#lib-pubres'); out.innerHTML = '<span class="spin"></span> Publishing…';
    try {
      const body = new URLSearchParams({ name: f.name.slice(0, 100), pgn: treeToPgn(f.tree, { Event: f.name }), orientation: f.color === 'w' ? 'white' : 'black' });
      const r = await fetch(`https://lichess.org/api/study/${p.id}/import-pgn`, { method: 'POST', headers: this.auth(), body });
      if (r.status === 401 || r.status === 403) throw new Error('Lichess refused: your token needs the "Study" write permission, and it must be your own study. Create a new token from the link in Settings.');
      if (!r.ok) throw new Error('Lichess returned ' + r.status + (r.status === 400 ? ' (a study can hold at most 64 chapters)' : ''));
      out.innerHTML = `<div class="fb best"><div class="t">Published "${esc(f.name)}"</div><div class="small">Share this link: <a href="https://lichess.org/study/${p.id}" target="_blank" rel="noopener">https://lichess.org/study/${p.id}</a> — others can paste it into "Import study". Make sure the study's visibility is Public.</div></div>`;
    } catch (e) { out.innerHTML = `<div class="fb blunder"><div class="small">${esc(e.message === 'Failed to fetch' ? 'Could not reach Lichess.' : e.message)}</div></div>`; }
  },
  newFromPgn() {
    modal('New file from PGN', `<label>Name</label><input type="text" id="np-name" placeholder="e.g. Friend's Vienna Game">
      <label>I play this as</label><select id="np-color"><option value="w">White</option><option value="b">Black</option></select>
      <label>PGN (variations and comments welcome)</label><textarea id="np-pgn" rows="9"></textarea><label>Or a .pgn file</label><input type="file" id="np-file" accept=".pgn,.txt">`,
      [{ label: 'Cancel' }, {
        label: 'Create', cls: 'primary', onClick: async box => {
          let t = $('#np-pgn', box).value; const fl = $('#np-file', box).files[0]; if (fl) t += '\n\n' + await fl.text();
          const name = $('#np-name', box).value.trim() || 'Imported file'; if (!t.trim()) { toast('Paste some PGN'); return false; }
          const f = { id: uid(), name, color: $('#np-color', box).value, desc: '', created: Date.now(), tree: newTree() };
          for (const g of t.split(/\n\s*\n(?=\s*\[)/)) importPgnIntoTree(f.tree, g, 'root', true);
          if (!countNodes(f.tree)) { toast('No readable moves'); return false; }
          const st = mainStartGuess(f); if (st) f.startId = st;
          Store.data.files.push(f); Store.save(); Rep.fileId = f.id; Rep.nodeId = fileStart(f); switchView('rep'); Rep.renderAll();
        }
      }]);
  },
};
// fingerprint of a file's moves, move order, notes and priorities (not drill progress) — tells whether the user edited a featured file
function fileSig(f) {
  const t = f.tree; let s = f.name + '|' + f.color + '|';
  const walk = id => { const n = t.nodes[id]; s += (n.uci || '') + '{' + (n.note || '') + '}' + (n.prio || '') + '['; n.children.forEach(walk); s += ']'; };
  walk('root');
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + '.' + s.length.toString(36);
}
// fingerprints of earlier published versions of each featured file (so copies people never edited can be updated)
const FEAT_PREV = {"0":["1w5asvm.uj","xbiknx.wr","1pu5k1l.295","ltzuqb.2ax","1lraunr.yj"],"1":["1vr5h44.xy","c3m7rd.1l9"],"2":["lois9q.tv","xlp0gn.1ki"],"3":["latlv6.cc","16surfb.cc","1wsvvhd.uj","1hjrdzh.vf","6ovpdn.d8"],"4":["156zxu2.10u","1jtdw75.1q6","ohhyvw.2ho"],"5":["z763fa.ov","1lxdsea.1c4"],"6":["17cjins.px","4wyoxi.1nc"],"7":["iihacx.bv","871tz8.vd"],"8":["gy15b7.fb","1mmoxlu.112"],"9":["zl2dov.9y","1d0vf54.11l"],"10":["1vznx87.et","1jlnlj6.f1","1by9ht0.il","1tyyso4.10f"],"11":["hcik9c.fr","1265tdc.109"],"12":["om4wgx.d1","12hphf7.155"],"13":["wvsv3j.u9","10laqnm.1wi"],"14":["1o5ducc.1ml","1jri4k1.28e"],"15":["wcds7z.dn","ry19h9.rz"],"16":["1k5mmc7.1ta","yni4i8.2l2"]};
// keep featured files up to date for people who already have them: replace unedited copies (drill progress kept), add newly published files
const FEAT_AUTO_V = 5; // bump when the bundled featured auto-notes change
function syncFeatured() {
  const D = Store.data; let upd = 0, add = 0;
  const mine = D.files.filter(f => f.featId != null);
  if (D.featSeen == null) D.featSeen = mine.length ? Math.min(FEATURED.length, 12) : FEATURED.length; // 12 = files published before this feature (later visits store featSeen)
  for (const f of mine) {
    const F0 = FEATURED[f.featId]; if (!F0) continue;
    const cur = fileSig(f), t = featuredTree(F0), fresh = { name: F0.name, color: F0.color, tree: t.tree }, want = fileSig(fresh);
    if (cur === want) {
      f.featSig = want;
      // same moves & notes, but the bundled auto-notes may be newer (plans/engine lines/traps): copy them over once per notes version
      if (f.featAutoV !== FEAT_AUTO_V) { const byPath = new Map(); const pk = (tr, id) => pathTo(tr, id).slice(1).map(n => n.uci).join(' ');
        for (const n of Object.values(t.tree.nodes)) if (n.auto) byPath.set(pk(t.tree, n.id), n.auto);
        for (const n of Object.values(f.tree.nodes)) { const a = byPath.get(pk(f.tree, n.id)); if (a) n.auto = { ...(n.auto || {}), ...a }; }
        f.featAutoV = FEAT_AUTO_V; } // saved below, no toast
      continue;
    }
    const untouched = f.featSig ? cur === f.featSig : (FEAT_PREV[f.featId] || []).includes(cur);
    if (!untouched) continue;
    // carry drill progress over to the same moves in the new version
    const prog = new Map(); const pk = (tr, id) => pathTo(tr, id).slice(1).map(n => n.uci).join(' ');
    for (const n of Object.values(f.tree.nodes)) if (n.srs) prog.set(pk(f.tree, n.id), n.srs);
    for (const n of Object.values(t.tree.nodes)) { const sv = prog.get(pk(t.tree, n.id)); if (sv) n.srs = sv; }
    f.tree = t.tree; f.name = F0.name; f.desc = F0.desc; if (t.startId) f.startId = t.startId; else delete f.startId; f.featSig = want; f.featAutoV = FEAT_AUTO_V; upd++;
  }
  for (let i = D.featSeen; i < FEATURED.length; i++) if (!D.files.some(f => f.featId === i) && !D.files.some(f => f.name === FEATURED[i].name && f.color === FEATURED[i].color)) { Library.addFeatured(i, false); add++; }
  // the site's creator always has every featured file (any browser, or the offline copy): add whatever is missing
  if ((Store.S.chesscomUser || '').toLowerCase() === SITE_OWNER)
    FEATURED.forEach((F0, i) => { if (!D.files.some(f => f.featId === i || (f.name === F0.name && f.color === F0.color))) { Library.addFeatured(i, false); add++; } });
  D.featSeen = FEATURED.length;
  if (upd || add) { Store.save(); setTimeout(() => toast(`📚 Featured repertoire updated${upd ? ` — ${upd} file${upd > 1 ? 's' : ''} refreshed` : ''}${add ? `${upd ? ',' : ' —'} ${add} new file${add > 1 ? 's' : ''} added` : ''}. Files you edited were left alone.`, 6000), 800); }
  else Store.save();
}
// rebuild a featured file's move tree (moves are stored compactly and replayed)
// Library cards (ChessReps style): the key position = where the main line first branches after the file's start
// (at least 4 and at most 12 moves in), shown as a small board
function keyFenRough(tree, id) { let n = tree.nodes[id]; for (let k = 0; n && n.children.length && k < 6; k++) n = tree.nodes[n.children[0]]; return n?.fen || START; }
// the opening-name map takes ~0.5 s to build: do it once, when the app is idle, instead of in the middle of a click
let _ecoWarm = null;
function warmEco(then) { if (_ecoMap) { then?.(); return; } if (!_ecoWarm) { _ecoWarm = []; setTimeout(() => { ecoMap(); const L = _ecoWarm; _ecoWarm = null; L.forEach(f => { try { f(); } catch (e) { } }); }, 60); } if (then) (_ecoWarm || []).push(then); }
function keyFen(tree, startId) {
  // the position where the opening starts: the file's own start ("after 1.e4 e5 2.Nc3"), or else the last position
  // along the main line, within the first 8 moves, that has its own opening name (Vienna Gambit after 3.f4)
  let id = startId || 'root', ply = 0; for (let n = tree.nodes[id]; n && n.parent; n = tree.nodes[n.parent]) ply++;
  if (ply >= 3) return tree.nodes[id].fen;
  if (!_ecoMap) { warmEco(() => { if (Cur === 'lib') Library.onShow(); }); return keyFenRough(tree, id); }
  const M = ecoMap(); let best = tree.nodes[id]?.fen || START, n = tree.nodes[id];
  for (let k = ply; n && n.children.length && k < 16; k++) { n = tree.nodes[n.children[0]]; if (M.get(fenKey(n.fen))) best = n.fen; }
  return best;
}
const _libT = new Map();
function libTree(L) { if (!_libT.has(L.id)) { const tree = newTree(); importPgnIntoTree(tree, L.pgn, 'root', true); _libT.set(L.id, { tree, startId: followMoves(tree, L.start) }); } return _libT.get(L.id); }
function libThumb(fen, color) { return `<div class="libthumb">${miniBoardHtml(fen, color).replace('--bs:120px;width:120px;height:120px', 'width:100%;height:auto;aspect-ratio:1')}</div>`; }
function libProg(ds) { const p = ds && ds.moves ? Math.round(ds.green / ds.moves * 100) : 0; return `<div class="libpb"><i style="width:${p}%"></i></div><div class="small muted">${ds ? `${ds.lines} line${ds.lines === 1 ? '' : 's'} · ${p}% learned${ds.reviewDue ? ` · ${ds.reviewDue} due` : ''}` : ''}</div>`; }
function featuredTree(F0) {
  const tree = newTree(F0.rootFen || START); const ids = ['root'];
  for (const [p, uci, x] of F0.nodes) {
    const id = addChild(tree, ids[p], uci); ids.push(id); if (!id) continue;
    if (x) { const n = tree.nodes[id]; if (x.n) n.note = x.n; if (x.a) n.auto = { ...x.a }; if (x.p) n.prio = x.p; }
  }
  return { tree, startId: F0.start ? ids[F0.start] : null };
}
// The file "starts" where the tree first branches or where your side first has a choice; keep the forced intro moves.
function mainStartGuess(f) {
  let id = 'root';
  while (f.tree.nodes[id].children.length === 1) { const c = f.tree.nodes[id].children[0]; const n = f.tree.nodes[c]; if (moverColor(f.tree, n) === f.color && id !== 'root') break; id = c; }
  return id === 'root' ? null : id;
}

// ===================================================================
// Coach: finds gaps (Lichess database) and dubious moves (Stockfish)
// ===================================================================
const Coach = {
  running: false, sugs: [], file: null,
  async run(f) {
    if (this.running) { this.running = false; return; }
    const r = await modal('🧠 Coach — find gaps in "' + f.name + '"', `
      <p class="small">The coach walks through your file and suggests what to add:</p>
      <ul class="small" style="margin:0 0 8px;padding-left:18px"><li><b>Missing replies</b>: opponent moves that are common in real games (Lichess database) but not in your file — with Stockfish's recommended answer.</li>
      <li><b>Unfinished lines</b>: lines that stop when it's your move.</li><li><b>Dubious moves</b>: your moves that Stockfish thinks lose value.</li></ul>
      <label>Flag opponent replies played in at least</label><select id="co-min"><option value="0.03">3% of games</option><option value="0.05" selected>5% of games</option><option value="0.1">10% of games</option><option value="0.15">15% of games</option><option value="0.2">20% of games</option></select>
      <label>Check positions up to move</label><select id="co-dep">${[4, 6, 8, 10, 12, 16, 25].map(d => `<option ${d === (Store.S.coachDep || 10) ? 'selected' : ''}>${d}</option>`).join('')}</select>
      <label>Check against</label>
      <label class="chk"><input type="checkbox" id="co-li" ${Store.S.lichessToken ? 'checked' : 'disabled'}> Lichess players (your rating filter)${Store.S.lichessToken ? '' : ' — needs a Lichess token'}</label>
      <label class="chk"><input type="checkbox" id="co-ma"> Masters games</label>
      <label class="chk"><input type="checkbox" id="co-my" ${Store.data.games.length ? 'checked' : 'disabled'}> My Chess.com games — what my opponents actually play${Store.data.games.length ? ` (${Store.data.games.length} loaded)` : ' — load them in My Games first'}</label>
      ${Store.S.lichessToken ? '' : '<p class="small" style="color:var(--inacc)">No Lichess token set — only Stockfish checks will run. Add a token in Settings to find missing replies.</p>'}`,
      [{ label: 'Cancel', value: null }, { label: 'Run coach', cls: 'primary', value: 'ok', onClick: box => { Store.S.coachDep = +$('#co-dep', box).value; box._v = { min: +$('#co-min', box).value, dep: +$('#co-dep', box).value, dbs: [['lichess', '#co-li'], ['masters', '#co-ma'], ['mine', '#co-my']].filter(([k, id]) => $(id, box).checked).map(([k]) => k) }; } }]);
    if (r !== 'ok') return;
    const o = $('#modal-box')._v; engines();
    this.running = true; this.sugs = []; this.file = f;
    const box = $('#rep-coachbox'); box.style.display = '';
    box.innerHTML = `<h3>🧠 Coach <span class="sp"></span><span class="small muted" id="co-st"></span><button class="small" id="co-stop">Stop</button><button class="small" id="co-addall" style="display:none">Add all missing replies</button><button class="small" id="co-close">✕</button></h3><div id="co-list"></div>`;
    $('#co-stop').onclick = () => { this.running = false; };
    $('#co-close').onclick = () => { this.running = false; box.style.display = 'none'; };
    $('#co-addall').onclick = () => { for (const s of this.sugs) if (s.kind === 'missing' && !s.done) this.apply(s, false); Store.save(); Rep.refresh(); this.render(); };
    const t = f.tree; const sid = fileStart(f);
    const nodes = []; const q = [sid];
    while (q.length) { const id = q.shift(); const n = t.nodes[id]; if (fullmove(n.fen) > o.dep) continue; nodes.push(n); q.push(...n.children); }
    // your own games as this color, all time controls and dates
    let myMap = null; if (o.dbs.includes('mine')) { st0(); myMap = await indexGames(Store.data.games.filter(g => g.my === f.color)); }
    function st0() { const e = $('#co-st'); if (e) e.textContent = 'reading your games…'; }
    let liveOk = { lichess: !!Store.S.lichessToken, masters: !!Store.S.lichessToken }, calls = 0;
    const LABEL = { lichess: 'Lichess', masters: 'Masters', mine: 'your games' };
    const st = $('#co-st'); const ev = async fen => { const e = await ENG.eval.queue(fen, { depth: 18 }); return { best: e.best, line: e.lines[0], bestSan: e.best ? tryMove(fen, e.best)?.san : null }; };
    for (let i = 0; i < nodes.length && this.running && Rep.fileId === f.id; i++) {
      const n = nodes[i]; st.textContent = `checking ${i + 1}/${nodes.length}…`;
      const mine = stm(n.fen) === f.color; const kids = n.children.map(c => t.nodes[c]);
      if (!mine) {
        if (terminalEval(n.fen) || !o.dbs.length) continue;
        // gather every selected source; a reply is a gap if ANY source plays it often enough
        const found = new Map();
        for (const db of o.dbs) {
          let j = null;
          if (db === 'mine') j = myMap ? queryIndex(myMap, n.fen) : null;
          else if (liveOk[db]) { try { await sleep(calls++ ? 350 : 0); j = await explorerFetch(n.fen, db); } catch (e) { if (e.message === 'AUTH') { liveOk.lichess = liveOk.masters = false; toast('Lichess token rejected — skipping Lichess checks'); } else if (e.message === 'RATE') await sleep(60000); } }
          if (!j) continue; const tot = j.white + j.draws + j.black; if (tot < (db === 'mine' ? 5 : 30)) continue;
          for (const m of j.moves) { const k = m.white + m.draws + m.black; if (k / tot < o.min || (db === 'mine' && k < 2) || kids.some(c => c.san === m.san)) continue;
            const e = found.get(m.san) || { san: m.san, src: [] }; e.src.push({ db, share: k / tot, games: k }); found.set(m.san, e); }
        }
        for (const g of found.values()) {
          const aft = tryMove(n.fen, g.san); if (!aft) continue; const e = await ev(aft.fen);
          const top = g.src.reduce((a, b) => b.share > a.share ? b : a);
          this.sugs.push({ kind: 'missing', nodeId: n.id, san: g.san, share: top.share, games: top.games, src: g.src, ans: e, fenAfter: aft.fen }); this.render();
        }
      } else {
        if (!kids.length) { if (terminalEval(n.fen)) continue; const e = await ev(n.fen); this.sugs.push({ kind: 'end', nodeId: n.id, ans: e }); this.render(); continue; }
        const b = await ev(n.fen);
        for (const c of kids) {
          if (c.uci === b.best) continue;
          const a = await ev(c.fen); const cl = classify(evalCp(b.line), evalCp(a.line), f.color, c.uci, b.best);
          if (['inaccuracy', 'mistake', 'blunder'].includes(cl.cls)) { this.sugs.push({ kind: 'dubious', nodeId: c.id, cls: cl.cls, b, a }); this.render(); }
        }
      }
    }
    const was = this.running; this.running = false;
    if ($('#co-st')) $('#co-st').textContent = (was ? 'Done' : 'Stopped') + ` · ${this.sugs.length} suggestion${this.sugs.length === 1 ? '' : 's'}`;
    if ($('#co-stop')) $('#co-stop').style.display = 'none';
    this.render(true);
  },
  label(s) {
    const t = this.file.tree; const n = t.nodes[s.nodeId]; if (!n) return '';
    const path = pathTo(t, s.nodeId).slice(1); const line = path.length ? sanLine(t, path) : 'the start';
    if (s.kind === 'missing') return `<b>Missing reply:</b> after <i>${esc(line)}</i> your opponent plays <b>${esc(s.san)}</b> — ${(s.src || [{ db: 'lichess', share: s.share, games: s.games }]).map(x => `${Math.round(x.share * 100)}% on ${x.db === 'mine' ? '<b>your games</b>' : x.db === 'masters' ? 'Masters' : 'Lichess'} (${x.games.toLocaleString()})`).join(', ')}. Stockfish answer: <b>${esc(s.ans.bestSan || '?')}</b> <span class="muted">(${fmtScore(s.ans.line)})</span>`;
    if (s.kind === 'end') return `<b>Unfinished line:</b> <i>${esc(line)}</i> stops when it's your move. Stockfish suggests <b>${esc(s.ans.bestSan || '?')}</b> <span class="muted">(${fmtScore(s.ans.line)} · ${esc(pvToSan(n.fen, s.ans.line?.pv || [], 6))})</span>`;
    const p = t.nodes[n.parent];
    return `<b>${CLS[s.cls].label}:</b> <i>${esc(line)}</i> — ${esc(n.san)} gives ${fmtScore(s.a.line)}; Stockfish prefers <b>${esc(s.b.bestSan || '?')}</b> (${fmtScore(s.b.line)}).`;
  },
  render(final) {
    const el = $('#co-list'); if (!el) return;
    if (!this.sugs.length) { el.innerHTML = `<div class="small muted">${final ? 'No gaps found with these settings — nice file! Try a lower % or a deeper move limit.' : 'Working… suggestions appear here as they are found.'}</div>`; return; }
    el.innerHTML = this.sugs.map((s, i) => `<div class="sug" style="${s.done ? 'opacity:.45' : ''}"><span class="tag ${s.kind === 'dubious' ? s.cls : s.kind === 'missing' ? 'inaccuracy' : 'good'}">${s.kind === 'missing' ? 'gap' : s.kind === 'end' ? 'extend' : 'check'}</span>
      <div class="tx small">${this.label(s)}</div><div class="row" style="flex-wrap:nowrap"><button class="small" data-go="${i}">Go to</button>${s.done ? '<span class="small muted">added</span>' : `<button class="small primary" data-ap="${i}">${s.kind === 'dubious' ? 'Add engine move' : 'Add'}</button>`}</div></div>`).join('');
    $$('[data-go]', el).forEach(b => b.onclick = () => { const s = this.sugs[+b.dataset.go]; Rep.nodeId = s.nodeId; Rep.refresh(); });
    $$('[data-ap]', el).forEach(b => b.onclick = () => { this.apply(this.sugs[+b.dataset.ap], true); });
    if ($('#co-addall')) $('#co-addall').style.display = this.sugs.some(s => s.kind === 'missing' && !s.done) ? '' : 'none';
  },
  apply(s, refresh) {
    const t = this.file.tree; if (!t.nodes[s.nodeId]) return;
    let id;
    if (s.kind === 'missing') { id = addChild(t, s.nodeId, s.san); if (id && s.ans.best) id = addChild(t, id, s.ans.best) || id; }
    else if (s.kind === 'end') id = s.ans.best ? addChild(t, s.nodeId, s.ans.best) : null;
    else { const n = t.nodes[s.nodeId]; id = s.b.best ? addChild(t, n.parent, s.b.best) : null; }
    s.done = true;
    if (refresh) { Store.save(); if (id) Rep.nodeId = id; Rep.refresh(); this.render(); Rep.renderFiles(); }
  },
};

const THEMES = {
  brown: { name: 'Brown (wood)', l: '#ebd8b7', d: '#ae8a68' }, green: { name: 'Green (Chess.com)', l: '#eeeed2', d: '#769656' },
  blue: { name: 'Blue', l: '#dee3e6', d: '#8ca2ad' }, gray: { name: 'Gray', l: '#d9d9d9', d: '#8f8f8f' },
  purple: { name: 'Purple', l: '#e8e0f2', d: '#9f86c0' }, ice: { name: 'Ice', l: '#e6f1f7', d: '#7fa6c4' },
};
const PIECE_STYLES = { classic: 'Classic', outline: 'Outlined', contrast: 'High contrast', large: 'Large' };
function applyLook() {
  const S = Store.S; const t = THEMES[S.theme] || THEMES.brown;
  document.documentElement.style.setProperty('--light', t.l); document.documentElement.style.setProperty('--dark', t.d);
  document.body.classList.remove(...Object.keys(PIECE_STYLES).map(k => 'pcs-' + k)); document.body.classList.add('pcs-' + (S.pieces || 'classic'));
  $('#btn-sound') && ($('#btn-sound').textContent = S.sound !== false ? '🔊' : '🔇');
}

// ===================================================================
// AI repertoire builder (Lichess database + Stockfish + your Chess.com games)
// ===================================================================
const OPENINGS = [
  ['w', 'Italian Game', '1. e4 e5 2. Nf3 Nc6 3. Bc4'], ['w', 'Ruy Lopez', '1. e4 e5 2. Nf3 Nc6 3. Bb5'], ['w', 'Scotch Game', '1. e4 e5 2. Nf3 Nc6 3. d4'],
  ['w', 'Evans Gambit', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4'], ['w', 'Vienna Game', '1. e4 e5 2. Nc3'], ['w', "King's Gambit", '1. e4 e5 2. f4'],
  ['w', '1.e4 vs everything (e4 repertoire)', '1. e4'], ['w', 'Open Sicilian (as White)', '1. e4 c5 2. Nf3'], ['w', 'Alapin vs Sicilian', '1. e4 c5 2. c3'],
  ['w', 'Smith-Morra Gambit', '1. e4 c5 2. d4 cxd4 3. c3'], ['w', 'vs French: Advance', '1. e4 e6 2. d4 d5 3. e5'], ['w', 'vs Caro-Kann: Advance', '1. e4 c6 2. d4 d5 3. e5'],
  ['w', "Queen's Gambit", '1. d4 d5 2. c4'], ['w', 'London System (vs 1...d5)', '1. d4 d5 2. Bf4'], ['w', 'London System (vs 1...Nf6)', '1. d4 Nf6 2. Bf4'],
  ['w', 'Catalan', '1. d4 Nf6 2. c4 e6 3. g3'], ['w', '1.d4 vs everything (d4 repertoire)', '1. d4'], ['w', 'English Opening', '1. c4'], ['w', 'Réti Opening', '1. Nf3 d5 2. c4'],
  ['b', 'Sicilian Defense (all lines)', '1. e4 c5'], ['b', 'Sicilian Najdorf', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6'], ['b', 'Sicilian Dragon', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6'],
  ['b', 'French Defense', '1. e4 e6'], ['b', 'Caro-Kann Defense', '1. e4 c6'], ['b', 'Scandinavian Defense', '1. e4 d5'], ['b', 'Pirc Defense', '1. e4 d6 2. d4 Nf6 3. Nc3 g6'],
  ['b', 'Alekhine Defense', '1. e4 Nf6'], ['b', '1...e5 vs 1.e4 (Open Games)', '1. e4 e5'], ['b', 'Petrov Defense', '1. e4 e5 2. Nf3 Nf6'],
  ['b', "Queen's Gambit Declined", '1. d4 d5 2. c4 e6'], ['b', 'Slav Defense', '1. d4 d5 2. c4 c6'], ['b', '1...d5 vs 1.d4 (all lines)', '1. d4 d5'],
  ['b', "King's Indian Defense", '1. d4 Nf6 2. c4 g6'], ['b', 'Nimzo-Indian Defense', '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4'], ['b', 'Grünfeld Defense', '1. d4 Nf6 2. c4 g6 3. Nc3 d5'],
  ['b', 'Dutch Defense', '1. d4 f5'], ['b', 'Modern Benoni', '1. d4 Nf6 2. c4 c5 3. d5 e6'],
];
// Turn plain-language preferences into rules: the last chess move mentioned is the move you want,
// the moves before it are the position/line where it applies. "X after <moves>" also works.
const SAN_RE = /^(O-O(-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](x[a-h])?[1-8](=?[QRBN])?)[+#]?[!?]*$/;
function parsePrefs(text) {
  const rules = [], errors = [];
  for (const raw of (text || '').split(/\n+/)) {
    const line = raw.trim(); if (!line) continue;
    const words = line.replace(/[,;()]/g, ' ').replace(/…/g, '...').split(/\s+/);
    const toks = [], dots = []; let afterIdx = -1;
    for (const w0 of words) {
      if (/^after$/i.test(w0)) { afterIdx = toks.length; continue; }
      const blackMark = /^(\d+)?\.{3}/.test(w0);
      const w = w0.replace(/^\d+\.+/, '').replace(/^\.+/, '').replace(/[.:]$/, '').replace(/0-0-0/, 'O-O-O').replace(/0-0/, 'O-O');
      if (w && SAN_RE.test(w)) { toks.push(w.replace(/[!?]+$/, '')); dots.push(blackMark); }
    }
    if (!toks.length) { errors.push(`Couldn't find a chess move in: "${line}"`); continue; }
    let san, ctx;
    let sanIdx;
    if (afterIdx > 0) { sanIdx = afterIdx - 1; san = toks[sanIdx]; ctx = toks.slice(afterIdx); } else { sanIdx = toks.length - 1; san = toks[sanIdx]; ctx = toks.slice(0, -1); }
    // check the context is a legal sequence from the start
    const c = new Chess(); let ok = true; for (const t of ctx) { try { if (!c.move(t)) { ok = false; break; } } catch (e) { ok = false; break; } }
    if (!ok) { errors.push(`The moves in "${line}" aren't a legal sequence from the start — write them like "1. d4 Nf6 2. c4 e6".`); continue; }
    const tmp = newTree(); importPgnIntoTree(tmp, ctx.join(' '), 'root', false); const end = mainEnd(tmp, 'root');
    // whose move is it? "...c5" = Black; "whatever White plays" = I'm Black (and vice versa); else whichever side the move is legal for
    let color = null; const low = line.toLowerCase();
    if (dots[sanIdx]) color = 'b';
    else if (/(whatever|whichever|if|when)\s+white|white\s+(plays|goes|chooses)/.test(low)) color = 'b';
    else if (/(whatever|whichever|if|when)\s+black|black\s+(plays|goes|chooses)/.test(low)) color = 'w';
    else if (ctx.length) {
      const f = tmp.nodes[end].fen.split(' '); const legalFor = side => { const g = [...f]; g[1] = side; g[3] = '-'; return !!tryMove(g.join(' '), san); };
      const lw = legalFor('w'), lb = legalFor('b'); color = lw && !lb ? 'w' : lb && !lw ? 'b' : null;
    }
    rules.push({ san, ctx, ctxKey: ctx.length ? fenKey(tmp.nodes[end].fen) : null, ctxText: ctx.length ? sanLine(tmp, pathTo(tmp, end).slice(1)) : '', color });
  }
  return { rules, errors };
}
// the preference that applies at this node (my turn), if any
function prefFor(tree, nodeId, rules, color) {
  const path = pathTo(tree, nodeId);
  for (const r of [...rules].sort((a, b) => b.ctx.length - a.ctx.length)) {
    if (r.color && r.color !== color) continue;
    let from = 0;
    if (r.ctxKey) { const i = path.findIndex(n => fenKey(n.fen) === r.ctxKey); if (i < 0) continue; from = i; }
    // only once per line: skip if I've already played this move since the context
    if (path.slice(from + 1).some(n => n.san && n.san.replace(/[+#]/g, '') === r.san.replace(/[+#]/g, '') && moverColor(tree, n) === color)) continue;
    // a preference already turned down earlier in this line isn't tried again
    if (path.slice(from + 1).some(n => n.auto?.prefReject === r.san)) continue;
    const m = tryMove(tree.nodes[nodeId].fen, r.san); if (m) return { rule: r, m };
  }
  return null;
}
const Builder = {
  running: false,
  async open(preset = {}) {
    const games = Store.data.games.length;
    const mp = modal('🤖 Build a repertoire with AI', `
      <p class="small muted" style="margin-top:-4px">The app builds a full file: the replies your opponents really play (Lichess database${games ? ' + your Chess.com games' : ''}) and a strong, practical answer for you at every turn (Stockfish 18). Edit, drill and annotate it afterwards.</p>
      <div class="fsec">1 · Opening</div>
      <select id="bd-open" style="width:100%"><option value="">— pick a popular opening, or type moves below —</option>${OPENINGS.map((o, i) => `<option value="${i}">${o[0] === 'w' ? '♔' : '♚'} ${esc(o[1])} — ${esc(o[2])}</option>`).join('')}</select>
      <input type="text" id="bd-moves" value="${esc(preset.moves || '')}" placeholder="Starting moves, e.g. 1. d4 Nf6 2. c4 e6" style="width:100%;margin-top:6px">
      <div class="fgrid" style="margin-top:8px">
        <span>I play</span><select id="bd-color"><option value="w">White</option><option value="b">Black</option></select>
        <span>Build until move</span><select id="bd-dep"><option>8</option><option selected>10</option><option>12</option><option>15</option></select>
        <span>Size</span><select id="bd-size"><option value="60">Compact (~60 positions)</option><option value="140" selected>Standard (~140)</option><option value="300">Big (~300)</option></select>
        <span>Database</span><select id="bd-db"><option value="lichess">Lichess players</option><option value="masters">Masters</option></select>
        <span>Opponent replies</span><select id="bd-min"><option value="0.03">≥ 3% of games</option><option value="0.06" selected>≥ 6% of games</option><option value="0.1">≥ 10% of games</option><option value="0.2">≥ 20% of games</option></select>
        <span></span><span></span>
      </div>
      <div class="fsec">2 · My preferred moves <span class="muted" style="font-weight:400">(optional — one per line, plain words are fine)</span></div>
      <textarea id="bd-prefs" rows="3"></textarea>
      <div class="small muted" style="margin-top:3px">Example: <i>In 1. d4 Nf6 2. c4 e6, whatever White plays I like ...c5</i></div>
      <div id="bd-prefs-ok" class="prefbox"></div>
      <div class="fgrid" style="margin-top:6px"><span>Use my preference if it's at most</span><select id="bd-tol"><option value="3">3% worse than best</option><option value="6" selected>6% worse (recommended)</option><option value="10">10% worse (style first)</option></select><span></span><span></span></div>
      <div class="fsec">3 · My Chess.com games</div>
      <label class="chk"><input type="checkbox" id="bd-mine" ${games ? 'checked' : 'disabled'}> Use my games ${games ? `(${games} loaded)` : '— load them in My Games first'}: add the replies I face often, keep my usual moves when they're sound, flag my weak habits</label>
      <div class="fgrid" style="margin-top:6px"><span>Add replies I faced in at least</span><select id="bd-mmin"><option value="0.05">5% of my games</option><option value="0.1" selected>10% of my games</option><option value="0.2">20% of my games</option></select><span></span><span></span></div>
      <div class="fsec">4 · Name</div>
      <input type="text" id="bd-name" value="${esc(preset.name || '')}" placeholder="auto" style="width:100%">
      ${Store.S.lichessToken ? '' : '<p class="small" style="color:var(--inacc)">No Lichess token: opponent replies will come from Stockfish' + (games ? ' and your games' : '') + ' only. Add a token in Settings for real-world frequencies.</p>'}`,
      [{ label: 'Cancel', value: null }, {
        label: 'Build it', cls: 'primary', value: 'ok', onClick: box => {
          const moves = $('#bd-moves', box).value.trim();
          if (moves) { const t = newTree(); const r = importPgnIntoTree(t, moves, 'root', false); if (r.errors) { toast('Those starting moves aren\'t legal'); return false; } }
          const pr = parsePrefs($('#bd-prefs', box).value);
          if (pr.errors.length) { $('#bd-prefs-ok', box).innerHTML = '<span style="color:var(--blun)">' + pr.errors.map(esc).join('<br>') + '</span>'; return false; }
          const bad = pr.rules.find(r => r.color && r.color !== $('#bd-color', box).value);
          if (bad) { toast(`${bad.san} is a ${bad.color === 'w' ? 'White' : 'Black'} move — set "I play" to ${bad.color === 'w' ? 'White' : 'Black'} (or fix the preference).`, 4500); return false; }
          box._v = { moves, color: $('#bd-color', box).value, dep: +$('#bd-dep', box).value, size: +$('#bd-size', box).value, min: +$('#bd-min', box).value, db: $('#bd-db', box).value, mine: $('#bd-mine', box).checked, mmin: +$('#bd-mmin', box).value, name: $('#bd-name', box).value.trim(), prefs: pr.rules, tol: +$('#bd-tol', box).value };
        }
      }]);
    const sel = $('#bd-open'); if (preset.color) $('#bd-color').value = preset.color;
    sel.onchange = () => { const o = OPENINGS[+sel.value]; if (!o) return; $('#bd-moves').value = o[2]; $('#bd-color').value = o[0]; $('#bd-name').placeholder = o[1] + ' (AI)'; showPrefs(); };
    const showPrefs = () => {
      const txt = $('#bd-prefs').value; const box = $('#bd-prefs-ok'); const col = $('#bd-color').value;
      if (!txt.trim()) { box.innerHTML = '<span class="muted">The AI will pick your moves itself.</span>'; return; }
      const out = [];
      for (const line of txt.split(/\n+/)) {
        if (!line.trim()) continue;
        const pr = parsePrefs(line);
        if (pr.errors.length) { out.push(`<span class="muted">… “${esc(line.trim().slice(0, 50))}” — ${/legal/.test(pr.errors[0]) ? 'those moves aren\'t a legal sequence yet' : 'no chess move found yet'}</span>`); continue; }
        const r = pr.rules[0];
        let h = `✓ Play <b>${esc(r.san)}</b> ${r.ctxText ? 'in every line after <b>' + esc(r.ctxText) + '</b>' : 'whenever it fits'}`;
        if (r.color && r.color !== col) h += ` <span style="color:var(--inacc)">— that's a ${r.color === 'w' ? 'White' : 'Black'} move, but "I play" is set to ${col === 'w' ? 'White' : 'Black'}.</span> <button class="small" data-setcol="${r.color}">Switch to ${r.color === 'w' ? 'White' : 'Black'}</button>`;
        out.push(h);
      }
      box.innerHTML = out.join('<br>');
      $$('[data-setcol]', box).forEach(b => b.onclick = () => { $('#bd-color').value = b.dataset.setcol; showPrefs(); });
    };
    let _pt; $('#bd-prefs').oninput = () => { clearTimeout(_pt); _pt = setTimeout(showPrefs, 450); }; $('#bd-color').onchange = showPrefs; showPrefs();
    const r = await mp;
    if (r !== 'ok') return;
    this.build($('#modal-box')._v);
  },
  async build(o) {
    engines();
    const preName = OPENINGS.find(x => x[2] === o.moves)?.[1];
    const f = { id: uid(), name: o.name || ((preName || (o.moves || 'Repertoire')) + ' (AI)'), color: o.color, desc: `Built by Opening Lab AI: ${o.db === 'masters' ? 'Masters' : 'Lichess'} database${o.mine ? ' + your Chess.com games' : ''} + Stockfish 18, up to move ${o.dep}.` + (o.prefs?.length ? ` Your preferences: ${o.prefs.map(r => r.san + (r.ctxText ? ' (after ' + r.ctxText + ')' : '')).join('; ')}.` : ''), created: Date.now(), tree: newTree(), ai: true };
    if (o.moves) importPgnIntoTree(f.tree, o.moves, 'root', false);
    const sid = o.moves ? mainEnd(f.tree, 'root') : 'root'; if (sid !== 'root') f.startId = sid;
    Store.data.files.push(f); Store.save();
    Rep.fileId = f.id; Rep.nodeId = sid; switchView('rep'); Rep.renderAll();
    const box = $('#rep-coachbox'); box.style.display = '';
    box.innerHTML = `<h3>🤖 Building "${esc(f.name)}" <span class="sp"></span><span class="small muted" id="bd-st"></span><button class="small" id="bd-stop">Stop</button></h3><div class="prog"><div id="bd-prog" style="width:0"></div></div><div class="small muted" id="bd-log" style="margin-top:6px;max-height:140px;overflow:auto"></div>`;
    $('#bd-stop').onclick = () => { this.running = false; };
    this.running = true;
    const log = t => { const el = $('#bd-log'); if (el) { el.insertAdjacentHTML('afterbegin', `<div>${t}</div>`); } };
    // index of my games as this color
    let myMap = null;
    if (o.mine && Store.data.games.length) { log('Indexing your Chess.com games…'); myMap = await indexGames(Store.data.games.filter(g => g.my === o.color)); }
    const t = f.tree; const q = [{ id: sid, p: 1 }]; let done = 0, exCalls = 0, exOk = !!Store.S.lichessToken;
    const getEx = async fen => {
      if (!exOk) return null;
      try { if (exCalls++) await sleep(300); return await explorerFetch(fen, o.db); }
      catch (e) { if (e.message === 'AUTH') { exOk = false; log('⚠ Lichess token rejected — continuing with Stockfish only'); } else if (e.message === 'RATE') { log('Lichess rate limit — pausing 60 s…'); await sleep(60000); } return null; }
    };
    const myStats = (map, fen) => map ? queryIndex(map, fen) : null;
    const wdl = (m, col) => col === 'w' ? `${m.white}W ${m.draws}D ${m.black}L` : `${m.black}W ${m.draws}D ${m.white}L`;
    while (q.length && this.running && Rep.fileId === f.id) {
      q.sort((a, b) => b.p - a.p);
      const { id, p } = q.shift(); const n = t.nodes[id]; if (!n) continue;
      if (fullmove(n.fen) > o.dep || terminalEval(n.fen) || done >= o.size) continue;
      done++; $('#bd-st').textContent = `${done} positions`; $('#bd-prog').style.width = Math.min(100, done / o.size * 100) + '%';
      const ex = await getEx(n.fen);
      if (ex?.opening && (!n.auto || !n.auto.name)) { const parentName = n.parent && t.nodes[n.parent].auto?.name; if (ex.opening.name !== parentName) n.auto = { ...(n.auto || {}), name: `${ex.opening.eco} ${ex.opening.name}` }; else n.auto = { ...(n.auto || {}), name: ex.opening.eco + ' ' + ex.opening.name, inherited: true }; }
      const mine = myStats(myMap, n.fen);
      if (stm(n.fen) !== o.color) {
        // ---- opponent to move: add the replies people really play ----
        const add = new Map();
        if (ex) { const tot = ex.white + ex.draws + ex.black; if (tot >= 20) for (const m of ex.moves.slice(0, 8)) { const k = m.white + m.draws + m.black; if (k / tot >= o.min) add.set(m.san, { san: m.san, share: k / tot, src: 'db' }); } }
        if (mine) { const tot = mine.white + mine.draws + mine.black; for (const m of mine.moves) { const k = m.white + m.draws + m.black; if (k >= 2 && k / Math.max(1, tot) >= (o.mmin ?? 0.1)) { const e = add.get(m.san); if (e) e.mine = m; else add.set(m.san, { san: m.san, share: Math.max(0.05, k / Math.max(1, tot) * 0.5), src: 'mine', mine: m }); } } }
        if (!add.size) {
          // no database info: Stockfish's top candidates for the opponent
          const r = await ENG.eval.queue(n.fen, { depth: 14, multipv: 3 }); const best = r.lines[0]; const s = o.color === 'w' ? -1 : 1;
          for (const l of r.lines) if (l.pv?.[0] && Math.abs(scoreCp(l) - scoreCp(best)) <= 60) { const mm = tryMove(n.fen, l.pv[0]); if (mm) add.set(mm.san, { san: mm.san, share: 1 / r.lines.length, src: 'engine' }); }
        }
        const list = [...add.values()].sort((a, b) => b.share - a.share).slice(0, 5);
        for (const r of list) {
          const cp = p * r.share; if (cp < 0.01 && r.src !== 'mine') continue;
          const cid = addChild(t, id, r.san); if (!cid) continue;
          if (r.mine) { const c = t.nodes[cid]; const k = r.mine.white + r.mine.draws + r.mine.black; c.auto = { ...(c.auto || {}), faced: `You've faced this ${k}× in your games (${wdl(r.mine, o.color)})` }; }
          q.push({ id: cid, p: cp });
        }
      } else {
        // ---- my move: strong and practical ----
        const r = await ENG.eval.queue(n.fen, { depth: 16, multipv: 3 });
        if (!r.lines.length) continue;
        const s = o.color === 'w' ? 1 : -1; const bestW = winPct(s * scoreCp(r.lines[0]));
        let pick = r.lines[0].pv[0], why = 'Stockfish\'s choice';
        // practical: among moves within ~3% win chance of the best, prefer the most played
        if (ex) {
          const ok = r.lines.filter(l => bestW - winPct(s * scoreCp(l)) < 3).map(l => tryMove(n.fen, l.pv[0])).filter(Boolean);
          const pop = san => { const m = ex.moves.find(x => x.san === san); return m ? m.white + m.draws + m.black : 0; };
          const top = ok.sort((a, b) => pop(b.san) - pop(a.san))[0]; if (top && pop(top.san) > 0 && top.uci !== pick) { pick = top.uci; why = 'popular and as good as Stockfish\'s top move'; }
        }
        let note = null, prefUsed = false;
        const pf = o.prefs?.length ? prefFor(t, id, o.prefs, o.color) : null;
        if (pf) {
          const inPv = r.lines.find(l => l.pv[0] === pf.m.uci);
          let pw; if (inPv) pw = winPct(s * scoreCp(inPv)); else { const te = terminalEval(pf.m.fen); const pr = te ? null : await ENG.eval.queue(pf.m.fen, { depth: 16 }); pw = winPct(s * evalCp(te || pr.lines[0])); }
          if (bestW - pw <= (o.tol ?? 6)) { pick = pf.m.uci; prefUsed = true; note = `Your preference (${pf.m.san}${pf.rule.ctxText ? ' in ' + pf.rule.ctxText : ''}) — Stockfish says it's sound here.`; }
          else { const bs = tryMove(n.fen, pick)?.san; note = `⚠ You prefer ${pf.m.san} here, but in this position it's clearly worse (about ${Math.round(bestW - pw)}% less winning chance). Used ${bs} instead.`; log(`⚠ Preference ${esc(pf.m.san)} not used after ${esc(sanLine(t, pathTo(t, id).slice(1)))} — too risky here`); }
        }
        const usual = prefUsed ? null : mine?.moves[0]; const uk = usual ? usual.white + usual.draws + usual.black : 0;
        if (usual && uk >= 2 && !(note && note.startsWith('⚠ You prefer'))) {
          let uw; const inPv = r.lines.find(l => l.pv[0] === usual.uci);
          if (inPv) uw = winPct(s * scoreCp(inPv)); else { const ur = await ENG.eval.queue(tryMove(n.fen, usual.uci).fen, { depth: 14 }); uw = winPct(s * evalCp(terminalEval(tryMove(n.fen, usual.uci).fen) || ur.lines[0])); }
          if (bestW - uw < 5) {
            pick = usual.uci; const wins = o.color === 'w' ? usual.white : usual.black; const sc = (wins + usual.draws / 2) / uk;
            note = `Your usual move (played ${uk}× — ${wdl(usual, o.color)}). Stockfish agrees it's sound` + (uk >= 4 && sc <= 0.4 ? `, but you've scored only ${Math.round(sc * 100)}% with it — the problem is in the moves that follow, so study this line's continuations.` : '.');
          }
          else { const bs = tryMove(n.fen, pick)?.san; note = `⚠ You usually play ${usual.san} here (${uk}×, ${wdl(usual, o.color)}), but Stockfish rates it clearly worse. ${bs} is better.`; log(`⚠ Weak habit found: ${esc(usual.san)} after ${esc(sanLine(t, pathTo(t, id).slice(1)))}`); }
        }
        const cid = addChild(t, id, pick); if (!cid) continue;
        const c = t.nodes[cid]; const pl = r.lines.find(l => l.pv[0] === pick) || r.lines[0];
        c.auto = { ...(c.auto || {}), eval: fmtScore(pl), why: prefUsed ? 'your preference' : why };
        if (note) c.auto.mine = note;
        if (pf && !prefUsed) c.auto.prefReject = pf.rule.san;
        q.push({ id: cid, p });
      }
      if (done % 5 === 0) { Store.save(); if (Rep.fileId === f.id) { Rep._treeOnly(); } }
    }
    const stopped = !this.running; this.running = false;
    Store.save(); Rep.renderAll();
    const st = drillStats(f);
    const b2 = $('#rep-coachbox'); b2.style.display = '';
    b2.innerHTML = `<h3>🤖 ${stopped ? 'Stopped' : 'Built'} "${esc(f.name)}" <span class="sp"></span><button class="small" id="bd-x">✕</button></h3>
      <div class="small">${st.lines} lines, ${st.moves} of your moves. Notes marked 🏷 were added automatically (opening names, evals${o.mine ? ', what you face in your games and your weak habits' : ''}). Next: skim the lines, add your own notes, then 🎯 Drill.</div>`;
    $('#bd-x').onclick = () => b2.style.display = 'none';
    Sound.play('end');
  },
};

// ===================================================================
// Auto-notes: opening names, evals and traps for an existing file
// ===================================================================
const AutoNotes = {
  running: false,
  async run(f) {
    if (this.running) { this.running = false; return; }
    engines(); this.running = true;
    const t = f.tree; const ids = []; (function walk(id) { ids.push(id); for (const c of t.nodes[id].children) walk(c); })('root');
    const box = $('#rep-coachbox'); box.style.display = '';
    box.innerHTML = `<h3>🏷 Auto-notes <span class="sp"></span><span class="small muted" id="an-st"></span><button class="small" id="an-stop">Stop</button></h3><div class="prog"><div id="an-prog" style="width:0"></div></div>`;
    $('#an-stop').onclick = () => { this.running = false; };
    let exOk = !!Store.S.lichessToken, traps = 0, calls = 0;
    for (let i = 0; i < ids.length && this.running; i++) {
      const n = t.nodes[ids[i]]; $('#an-st').textContent = `${i + 1}/${ids.length}`; $('#an-prog').style.width = ((i + 1) / ids.length * 100) + '%';
      n.auto = n.auto || {};
      if (exOk && !n.auto.name) { try { if (calls++) await sleep(250); const j = await explorerFetch(n.fen, 'masters'); if (j.opening) { const pn = n.parent && t.nodes[n.parent].auto?.name; n.auto.name = j.opening.eco + ' ' + j.opening.name; if (pn === n.auto.name) n.auto.inherited = true; } } catch (e) { if (e.message === 'AUTH') exOk = false; } }
      if (terminalEval(n.fen)) continue;
      const r = await ENG.eval.queue(n.fen, { depth: 16 }); const l = r.lines[0]; if (!l) continue;
      if (n.parent) n.auto.eval = fmtScore(l);
      // trap: the opponent's move in your file is a real mistake — show how to punish it
      if (n.parent && moverColor(t, n) !== f.color) {
        const pr = await ENG.eval.queue(t.nodes[n.parent].fen, { depth: 16 });
        const s = f.color === 'w' ? 1 : -1; const gain = winPct(s * evalCp(l)) - winPct(s * evalCp(pr.lines[0]));
        if (gain >= 15) { const bs = r.best ? tryMove(n.fen, r.best)?.san : null; n.auto.trap = `⚠ Trap: ${n.san} is a mistake — punish it with ${bs || 'the engine move'} (${fmtScore(l)}).`; traps++; }
        else delete n.auto.trap;
      }
      if (i % 8 === 0) Store.saveSoon();
    }
    this.running = false; Store.save(); Rep.refresh();
    box.innerHTML = `<h3>🏷 Auto-notes done <span class="sp"></span><button class="small" id="an-x">✕</button></h3><div class="small">Added opening names${traps ? ` and found ${traps} trap${traps > 1 ? 's' : ''} your opponents fall into` : ''}. They show under each position's notes (your own notes are untouched).</div>`;
    $('#an-x').onclick = () => box.style.display = 'none';
  },
};
function autoHtml(n) {
  const a = n.auto; if (!a) return '';
  const parts = [];
  if (a.name && !a.inherited) parts.push(`📖 ${esc(a.name)}`);
  // the eval only rides along with an opening name — an eval on its own is just noise on every move
  if (a.eval && parts.length) parts.push(`eval ${esc(a.eval)}`);
  let h = parts.length ? `<div>🏷 ${parts.join(' · ')}</div>` : '';
  // the plan for this opening (both sides' main ideas) and the engine's main line, shown where the name changes
  if (a.name && !a.inherited) { const pl = planFor(a.name); if (pl) h += `<div class="an-plan">🧭 <b>Plan:</b> ${esc(pl)}</div>`; }
  if (a.line && a.name && !a.inherited) h += `<div class="an-line">⚙ <b>Engine line:</b> ${esc(a.line)}</div>`;
  if (a.trap) h += `<div style="color:var(--inacc)">${esc(a.trap)}</div>`;
  if (a.faced) h += `<div>👥 ${esc(a.faced)}</div>`;
  if (a.mine) h += `<div>${a.mine.startsWith('⚠') ? '<span style="color:var(--mist)">' + esc(a.mine) + '</span>' : '🙋 ' + esc(a.mine)}</div>`;
  return h ? `<div class="small" style="margin-top:6px;padding:6px 8px;border-radius:6px;background:#1a2230">${h}</div>` : '';
}

// ===================================================================
// Weakness report: which opening lines lose you the most games
// ===================================================================
const _wsCache = new Map();
function weakSpots(games, max = 10) {
  const k = games.length + '|' + (games[0]?.id || '') + '|' + max + '|' + Store.gamesVer;
  if (_wsCache.has(k)) return _wsCache.get(k);
  const r = _weakSpots(games, max); _wsCache.clear(); _wsCache.set(k, r); return r;
}
function _weakSpots(games, max) {
  const groups = new Map();
  for (const g of games) {
    const body = g.pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ');
    const toks = body.split(/\s+/).map(t => t.replace(/^\d+\.+/, '')).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
    for (const k of [2, 4, 6]) {
      if (toks.length < k) break;
      const key = g.my + '|' + toks.slice(0, k).join(' ');
      const e = groups.get(key) || { my: g.my, moves: toks.slice(0, k), n: 0, W: 0, D: 0, L: 0, ids: [] };
      e.n++; e[g.res]++; e.ids.push(g.id); groups.set(key, e);
    }
  }
  const out = [...groups.values()].filter(e => e.n >= 5).map(e => ({ ...e, score: (e.W + e.D / 2) / e.n }))
    .filter(e => e.score <= 0.45).sort((a, b) => b.n * (0.5 - b.score) - a.n * (0.5 - a.score));
  // drop a longer line if it just repeats its shorter parent's numbers
  const res = [];
  for (const e of out) { if (res.some(r => r.my === e.my && r.n === e.n && e.moves.join(' ').startsWith(r.moves.join(' ')))) continue; res.push(e); if (res.length >= max) break; }
  return res;
}
// Opening leaks (Dec 24): group your games by where your repertoire file runs out (the last position your file covers +
// the move played there) and flag spots with 3+ games where you score 40% or less
function openingLeaks(games) {
  const have = { w: new Set(), b: new Set() }; for (const f of awake(Store.data.files)) for (const n of Object.values(f.tree.nodes)) have[f.color]?.add(fenKey(n.fen));
  const G = new Map();
  for (const g of games) {
    if (!have[g.my]?.size) continue; let P; try { P = fullGame(g); } catch (e) { continue; } if (P.fens[0] !== START) continue;
    let i = 1; while (i < P.fens.length && have[g.my].has(fenKey(P.fens[i]))) i++;
    if (i >= P.fens.length || i < 4) continue; // never left the file, or left it in the first two moves
    const k = g.my + fenKey(P.fens[i - 1]) + '|' + P.sans[i - 1];
    const x = G.get(k) || { color: g.my, sans: P.sans.slice(0, i), n: 0, pts: 0 }; x.n++; x.pts += g.res === 'W' ? 1 : g.res === 'D' ? .5 : 0; G.set(k, x);
  }
  return [...G.values()].filter(x => x.n >= 3 && x.pts / x.n <= .4).map(x => ({ ...x, score: x.pts / x.n, line: movesText(x.sans).split(' ').slice(-6).join(' ') })).sort((a, b) => (b.n * (1 - b.score)) - (a.n * (1 - a.score)));
}
// open a line in Analysis (from Insights / My Games openings, Dec 24) — save it to a file from there with "+ Save line to a file"
function openInAnalysis(sans, col) { try { Ana.loadPgn(movesText(sans), col || null); } catch (e) { toast('Could not open this line'); return; } switchView('ana'); Ana.nav('end'); }
// the same game seen from the opponent's side (Insights peers); shares the parsed game and side-independent work via _src
function flipGame(g) { return { ...g, id: g.id + '~', _src: g.id, my: g.my === 'w' ? 'b' : 'w', res: g.res === 'W' ? 'L' : g.res === 'L' ? 'W' : g.res }; }
function movesText(sans) { return sans.map((s, i) => (i % 2 === 0 ? (i / 2 + 1) + '. ' : '') + s).join(' '); }
// name a line from the openings Chess.com recorded for those games (shared part of the names, else the most common family)
function lineOpening(ids) {
  const byId = new Map(Store.data.games.map(g => [g.id, g]));
  const names = ids.map(id => byId.get(id)?.opening).filter(n => n && !/^(Unknown|ECO)/.test(n));
  if (!names.length) return '';
  const ws = names.map(n => openingFamily(n).fam.split(' ')); let k = 0;
  while (ws.every(w => w[k] && w[k] === ws[0][k])) k++;
  if (k >= 2) return ws[0].slice(0, k).join(' ').replace(/:$/, '');
  const cnt = new Map(); for (const n of names) { const b = openingFamily(n).base; cnt.set(b, (cnt.get(b) || 0) + 1); }
  return [...cnt].sort((a, b) => b[1] - a[1])[0][0];
}
function filesAt(fen, color) { return [...new Set((repIndex().get(fenKey(fen)) || []).filter(h => h.node.id !== 'root' && (!color || h.file.color === color)).map(h => h.file.name))]; }
function weakHtml(list, compact) {
  if (!list.length) return '<div class="small muted">No clear weak spots yet (needs at least 5 games in a line with a score of 45% or less).</div>';
  return `<div class="dr-grid wk-grid">${list.map((e, i) => {
    const t = newTree(); importPgnIntoTree(t, movesText(e.moves), 'root', false); const end = t.nodes[mainEnd(t, 'root')];
    const fl = filesAt(end.fen, e.my); e.name = e.name ?? lineOpening(e.ids);
    return `<div class="dr-opt wk f${e.my}">
      <span class="dr-t" title="${esc(e.name || movesText(e.moves))}"><span class="pill ${e.my}">${e.my === 'w' ? '♔ White' : '♚ Black'}</span> ${esc(e.name || 'Opening')}</span>
      <span class="dr-d wk-line">${esc(movesText(e.moves))}</span>
      <span class="dr-d">${e.n} games · ${e.W}W ${e.D}D ${e.L}L · <b style="color:var(--blun)">${Math.round(e.score * 100)}%</b></span>
      ${compact ? '' : `<span class="dr-d">${fl.length ? `<span style="color:var(--good)">✓ in ${esc(fl.slice(0, 2).join(', '))}${fl.length > 2 ? ' +' + (fl.length - 2) : ''}</span>` : '<span style="color:var(--inacc)">✗ not in your files</span>'}</span>`}
      <span class="wk-btns"><button class="small" data-wa="${i}">Analyze</button>${compact || fl.length ? '' : ` <button class="small primary" data-wb="${i}">🤖 Build</button>`}</span>
    </div>`;
  }).join('')}</div>`;
}
function wireWeak(el, list) {
  $$('[data-wa]', el).forEach(b => b.onclick = () => { const e = list[+b.dataset.wa]; const t = newTree(); importPgnIntoTree(t, movesText(e.moves), 'root', false); Ana.loadPath(pathTo(t, mainEnd(t, 'root'))); Ana.myColor = e.my; Ana.openName = e.name ?? lineOpening(e.ids); Ana.board.setOrientation(e.my); switchView('ana'); });
  $$('[data-wb]', el).forEach(b => b.onclick = () => { const e = list[+b.dataset.wb]; Builder.open({ moves: movesText(e.moves), color: e.my }); });
}

// ===================================================================
// Auto-sync recent Chess.com games when the app opens
// ===================================================================
// Dec 24: the Chess.com username in Settings is all it takes — the first time, EVERY game (all months, all time
// controls) is downloaded with a progress line; after that each app start (and "Check for new games") adds new ones.
let _syncing = null;
function syncGames(o = {}) { return _syncing ||= _syncGames(o).finally(() => { _syncing = null; }); }
async function _syncGames({ force = false } = {}) {
  const S = Store.S; const user = (S.chesscomUser || '').trim(); if (!user) return;
  const full = (S.fullSynced || '').toLowerCase() !== user.toLowerCase();
  if (!full && !force && (S.autoSync === false || Date.now() - (S.lastSync || 0) < 600e3)) return;
  const st = () => $('#gm-st'); const say = h => { const e = st(); if (e) e.innerHTML = h; };
  try {
    say('<span class="spin"></span> Checking Chess.com…');
    const r = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`);
    if (r.status === 404) throw new Error(`Chess.com user “${user}” not found — check the username in Settings`); if (!r.ok) throw new Error('Chess.com returned ' + r.status);
    const all = (await r.json()).archives || []; const arch = full ? all : all.slice(-2);
    if (full) toast(`Downloading all your Chess.com games (${all.length} month${all.length === 1 ? '' : 's'})…`, 4000);
    const have = new Map(Store.data.games.filter(g => !g.user || (g.user || '').toLowerCase() === user.toLowerCase()).map(g => [g.id, g])); let added = 0;
    for (let i = 0; i < arch.length; i++) {
      if (full) say(`<span class="spin"></span> Downloading your games… month ${i + 1} of ${arch.length} <div class="prog" style="margin-top:4px"><div style="width:${Math.round((i + 1) / arch.length * 100)}%"></div></div>`);
      const rr = await fetch(arch[i]); if (!rr.ok) continue; const j = await rr.json();
      for (const g of j.games || []) { if (g.rules !== 'chess' || !g.pgn) continue; const x = Games.fromChesscom(g, user); if (x && !have.has(x.id)) { have.set(x.id, x); added++; } }
    }
    Store.data.games = [...have.values()].sort((a, b) => b.end - a.end); if (full) S.fullSynced = user; S.lastSync = Date.now();
    await Store.saveGames(); Store.save(); GameMoves.warm(); setTimeout(() => BanCheck.run(), 2000);
    say(added ? `✓ ${added} new game${added === 1 ? '' : 's'} · ${Store.data.games.length} in total` : `✓ Up to date · ${Store.data.games.length} games`);
    if (added) { if (!full) toast(`Synced ${added} new Chess.com game${added > 1 ? 's' : ''}`); else toast(`✓ ${Store.data.games.length} games loaded — Insights starts reviewing them`, 5000); }
    if (Cur === 'games') Games.render(); if (Cur === 'home') Home.onShow(); if (Cur === 'ins') Insights.onShow?.(); Insights._key = null; setTimeout(() => Insights.tick?.(), 1000);
  } catch (e) { say(`<span style="color:var(--blun)">${esc(e.message === 'Failed to fetch' ? 'Could not reach Chess.com (offline?) — it will try again next time.' : e.message)}</span>`); }
}
function autoSync() { return syncGames(); }

// one compact "this week" line shown at the top of the Progress card (no extra graphic):
// moves learned, accuracy vs last week, days drilled and the streak
function weekSummary(fileId) {
  const P = Store.data.progress || {}; const F = awake(Store.data.files); const ids = fileId ? [fileId] : F.map(f => f.id);
  const learnedAt = d => { const last = {}; for (const k of Object.keys(P).sort()) { if (k > d) break; for (const [id, v] of Object.entries(P[k].files || {})) last[id] = v; } let l = 0; for (const id of ids) if (last[id]) l += last[id].l; return l; };
  const day = i => todayStr(new Date(Date.now() - i * DAY));
  const span = (a, b) => { let ok = 0, bad = 0, days = 0; for (let i = a; i < b; i++) { const e = P[day(i)]; if (e && e.ok + e.bad) { ok += e.ok; bad += e.bad; days++; } } return { ok, bad, days, acc: ok + bad ? ok / (ok + bad) * 100 : null }; };
  const w = span(0, 7), pw = span(7, 14);
  const gained = learnedAt(day(0)) - learnedAt(day(7));
  const st = streakInfo();
  if (!w.days && !pw.days && !st.count) return '';
  const chip = (v, t) => `<span class="wk-s"><b>${v}</b> ${t}</span>`;
  let acc = '—'; if (w.acc != null) { acc = Math.round(w.acc) + '%'; if (pw.acc != null) { const d = Math.round(w.acc - pw.acc); acc += d ? ` <span style="color:${d > 0 ? 'var(--good)' : 'var(--blun)'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>` : ''; } }
  return `<div class="wk-sum small"><span class="muted">This week:</span>${chip((gained > 0 ? '+' : '') + gained, 'moves learned')}${chip(acc, 'accuracy')}${chip(w.days + '/7', 'days drilled')}${chip(st.count ? '🔥 ' + st.count : '0', 'day streak')}</div>`;
}
function progressChart(fileId, days) {
  const P = Store.data.progress || {}; const F = Store.data.files;
  const dates = []; for (let i = days - 1; i >= 0; i--) dates.push(todayStr(new Date(Date.now() - i * DAY)));
  // learned % per day (carry the last known value forward)
  const last = {}; const pts = []; const bars = [];
  for (const k of Object.keys(P).sort()) if (k < dates[0]) for (const [id, v] of Object.entries(P[k].files || {})) last[id] = v;
  for (const d of dates) {
    const e = P[d]; if (e) for (const [id, v] of Object.entries(e.files || {})) last[id] = v;
    const ids = fileId ? [fileId] : F.map(f => f.id);
    let l = 0, m = 0; for (const id of ids) if (last[id]) { l += last[id].l; m += last[id].m; }
    pts.push(m ? l / m * 100 : null); bars.push(e ? { ok: e.ok, bad: e.bad } : { ok: 0, bad: 0 });
  }
  if (!pts.some(v => v != null) && !bars.some(b => b.ok + b.bad)) return '<div class="small muted">Drill a few lines and your progress will show up here.</div>';
  const W = 640, H = 60, pad = 26, bw = (W - pad) / days; const maxA = Math.max(5, ...bars.map(b => b.ok + b.bad));
  let svg = `<svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;height:auto;display:block">`;
  for (const g of [0, 25, 50, 75, 100]) { const y = H - g / 100 * (H - 10); svg += `<line x1="${pad}" x2="${W}" y1="${y}" y2="${y}" stroke="#2c323e"/><text x="0" y="${y + 4}" font-size="10" fill="#9aa3b5">${g}%</text>`; }
  bars.forEach((b, i) => { const x = pad + i * bw + bw * .15, w = bw * .7; const hOk = b.ok / maxA * (H - 10) * .45, hBad = b.bad / maxA * (H - 10) * .45; svg += `<rect x="${x}" y="${H - hOk}" width="${w}" height="${hOk}" fill="#5cc98a" opacity=".35"><title>${dates[i]}: ${b.ok} right, ${b.bad} wrong</title></rect><rect x="${x}" y="${H - hOk - hBad}" width="${w}" height="${hBad}" fill="#ef5a5a" opacity=".35"><title>${dates[i]}: ${b.ok} right, ${b.bad} wrong</title></rect>`; });
  let path = ''; pts.forEach((v, i) => { if (v == null) return; const x = pad + i * bw + bw / 2, y = H - v / 100 * (H - 10); path += (path ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1) + ' '; });
  svg += `<path d="${path}" fill="none" stroke="#6aa9ff" stroke-width="2.5"/>`;
  pts.forEach((v, i) => { if (v != null && (i === pts.length - 1 || i % Math.ceil(days / 10) === 0)) svg += `<circle cx="${pad + i * bw + bw / 2}" cy="${H - v / 100 * (H - 10)}" r="3" fill="#6aa9ff"><title>${dates[i]}: ${v.toFixed(0)}% learned</title></circle>`; });
  [0, Math.floor(days / 2), days - 1].forEach(i => { svg += `<text x="${pad + i * bw + bw / 2}" y="${H + 14}" font-size="10" fill="#9aa3b5" text-anchor="middle">${dates[i].slice(5)}</text>`; });
  svg += '</svg>';
  const tot = bars.reduce((a, b) => ({ ok: a.ok + b.ok, bad: a.bad + b.bad }), { ok: 0, bad: 0 }); const lastV = [...pts].reverse().find(v => v != null);
  return weekSummary(fileId) + svg + `<div class="small muted"><span style="color:#6aa9ff">━</span> % of your moves learned${lastV != null ? ` (now <b style="color:var(--text)">${lastV.toFixed(0)}%</b>)` : ''} · bars: answers per day, <span style="color:var(--good)">right</span> / <span style="color:var(--blun)">wrong</span> — ${tot.ok + tot.bad ? Math.round(tot.ok / (tot.ok + tot.bad) * 100) + '% right over this period' : 'no drilling in this period'}</div>`;
}

const HOWTO = [
  ['🚀 Getting started', `<ol><li><b>Home</b> is your dashboard: your mistake notebook is at the top, and 🎯 <b>Train today's openings</b> starts your daily review.</li><li><b>Add files</b>: your own (Repertoire → + New file), a starter or featured file (Library), or 🤖 <b>Build with AI</b>.</li><li><b>Drill</b> them until the bars turn green.</li><li><b>Play</b> your lines against Stockfish.</li><li><b>Load your Chess.com games</b> (My Games) to see where you leave your prep and what costs you points.</li><li>Add a free <b>Lichess token</b> in ⚙ Settings for the opening explorer.</li></ol>`],
  ['📁 Repertoire — building a file', `Pick a file on the right, then <b>play moves on the board</b> (click or drag, or type a move like <i>Nf3</i> in the box under the board) to add them. Alternatives become side lines. Click any move in the list to jump there; ← → keys step through moves.<br><b>Make main line</b> moves a side line to the top; <b>Delete move &amp; after</b> removes a branch. <b>Edit</b> renames, changes color, resets progress or deletes the file. <b>Start file at current move</b> sets where drills begin (e.g. after 1.e4 c5 2.Nf3).<br>The Stockfish and explorer panels show the engine's view and what people actually play — click a move in either to add it.`],
  ['💡 Opening explanations', `The featured openings (the site's own files) explain the ideas as you go: the plan behind a move, what to watch for, and the traps. Look for the ✎ mark on a move in the move list, the note under the board in a drill, or the file description in the Library. Every explanation is checked against Stockfish.`],
  ['🎨 Colors &amp; progress bars', `Each of <i>your</i> moves is colored: <span class="dot g"></span><b>green</b> = learned (right 3 times in a row), <span class="dot y"></span><b>yellow</b> = last answer right but not 3 in a row yet, <span class="dot r"></span><b>red</b> = last answer wrong, <span class="dot n"></span><b>gray</b> = never drilled. The dot after each line shows its weakest move. Progress bars use the same four colors — when there's no gray or red left, you've done everything; keep drilling to turn yellow into green.`],
  ['🎯 Drill', `The app plays the opponent's moves from your file; you play yours. Choose a file, all White/Black files, <b>📅 Daily review</b> (everything due), <b>📓 Mistake notebook</b>, <b>♟ Endgame trainer</b> (endgame positions from your reviewed games where you made a Mistake, Blunder or Miss — find the best move, then play it out vs Stockfish), or <b>📉 where I left my prep in lost games</b>.<br><b>Learn</b> shows the move; <b>Test</b> doesn't; <b>Weak spots</b> drills only red/shaky lines. <b>In order</b> goes line by line (continuing where lines split); <b>Random</b> shuffles. Every line comes up once per round.<br><b>Hints</b>: first press highlights the piece, second shows the move. A wrong move is checked by Stockfish — it tells you if it's fine (➕ add it to your file) or why it's bad (red arrow). ◀ ▶ under the board look back at earlier moves; ⏮/⏭ go to the previous/next line. Optional ⏱ timer and eval bar.`],
  ['📓 Mistake notebook', `Every position you miss in a drill, and your mistakes from Game Reviews of your games, are saved here. Review them in Drill → 📓 Mistake notebook: find the right move (two-step hints). Get one right on 4 separate reviews and it's mastered. It's also at the top of Home, with a board preview of each position — tap one to practise it.`],
  ['🤖 Build a repertoire with AI', `Library → Build a repertoire (or Repertoire → 🤖 Build with AI). Pick an opening or type starting moves, choose your color, depth and size. It adds the replies opponents really play (Lichess database + your Chess.com games) and a strong, practical move for you each time.<br><b>My preferred moves</b>: write how you like to play, one per line, e.g. <i>"In 1. d4 Nf6 2. c4 e6, whatever White plays I like ...c5"</i>. It uses your move wherever it's sound and tells you when it isn't.`],
  ['🧠 Coach &amp; 🏷 Auto-notes', `<b>Coach</b> (in a file) finds gaps: common opponent replies you haven't covered (Lichess, Masters and/or your own games), lines that stop on your move, and moves Stockfish dislikes — each with an Add button. <b>Auto-notes</b> labels positions with opening names, evals and traps.`],
  ['⚔ Play vs AI', `Choose a start (a random line from a file, all your files, or the normal position), your color, a strength from ≈600 to full Stockfish, and an optional clock. While the position is in your files, the AI plays from your prep; when it runs out, Stockfish takes over. You get feedback on every move and a warning when you leave your prep. <b>Premove</b>: move while the AI is thinking (red squares; right-click cancels). Finish with 📊 Game Review.`],
  ['📊 Analyze &amp; Game Review', `Load any PGN or FEN, or open a game from My Games / Play. <b>Game Review</b> rates every move (Brilliant, Great, Book, Best, Excellent, Good, Inaccuracy, Mistake, Miss, Blunder), shows each player's accuracy and an eval graph (click it to jump), and puts the rating badge on the moved piece. The coach card explains each move and can show the better line. <b>🎯 Practice my mistakes</b> turns your errors into puzzles. <b>Compare with my repertoire</b> shows where the game left your files.<br>If the game is one of your ⭐ saved games, the review is <b>saved with it</b>: reopening the game shows the summary, move badges, coach card and eval graph instantly (labelled with the date and depth), with a ↻ <b>Re-run</b> button. If the game changes, the saved review is ignored and you review it fresh.`],
  ['♟ My Games (Chess.com)', `Enter your username and fetch games (up to all time). You'll see your score per opening, your saved ⭐ games, and for every game where it left your prep. New games sync automatically when the app opens. In the explorer, choose <b>My Chess.com games</b> to see what you and your opponents play, filtered by time control and period.`],
  ['🔬 Insights', `Your play style from your own games, compared with your <b>peers</b> (your opponents in the same games, who are at your rating). While this tab is open, it reviews your rated games from the time range you pick (7 days, 30 days, 3 months, a year, all time or custom dates; time control comes from the sidebar) in the background at a quick depth (it pauses when you leave the tab; ⭐ games you already ran Game Review on count right away). You get a <b>Strengths / Work on</b> summary, then <b>Accuracy</b> (trend, by phase, in your prep vs right after it, by color, time control and result), <b>Move quality</b> (each move type per game, blunders per 100 moves by phase, missed mates, winning positions converted, which piece your mistakes are with), <b>Style</b> (tactics found and missed, sacrifices, open vs closed positions, queen trades), <b>Time management</b> (needs games fetched with clock times: time per move, time trouble, losses on time) and <b>Mental game</b> (after a loss vs a win, comebacks, game length, opponent rating). <b>📖 Openings</b> (by color, named from the moves; 🤖 builds a file for an opening you score under 47% in; 🎯 drills where you left prep), <b>🎭 You play most like…</b> (a style match, not strength) and the <b>🗺 Repertoire coverage</b> family tree (blue = in your files, red = the opponent played something you have no prep for, orange = you left your own file; click a box to open its branch, ↗ opens it in Analyze). `],
  ['🎛 Game filter', `One filter controls every game view in the app — <b>My Games</b>, <b>Home</b> (rating trend and Recent games), the <b>explorer</b> and <b>Drill's</b> "where I left my prep". Pick a time period and a time control in the sidebar (under the tabs on a phone). All your games stay imported — the filter only chooses which ones are shown; All time / All time controls shows everything again.`],
  ['📚 Library &amp; sharing', `Featured files come with the site; starter files cover popular openings. Import any public <b>Lichess study</b> by link, browse a Lichess user's studies, or <b>publish</b> your file to a study you created (token with Study permission needed). Copy/Download PGN to share a file directly.<br>Each file card in the Library shows its <b>progress bar</b> once you've added it — green is learned, yellow in progress, red wrong, gray not done.`],
  ['💾 Backups &amp; other devices', `Everything is stored in this browser only. <b>⚙ Settings → Download backup</b> saves your files, progress, notebook and streak. To use another device or browser, open the site there and <b>Restore</b> the backup (or drag the file onto the page). Back up regularly — clearing browser data deletes your progress.`],
  ['⚙ Settings &amp; shortcuts', `Lichess token, explorer ratings/speeds, Chess.com username, board theme, piece style, sounds (🔊 in the top bar), engine depths, notes box. Keys: ← → step through moves, ↑/↓ start/end, <b>f</b> flips the board. Type moves in the box under any board. <b>Arrows:</b> right-click and drag on any board to draw an arrow (Shift = red, Alt/Option = blue); right-click a square to highlight it; draw the same arrow again to remove it. Arrows clear when you move.`],
];

// static mini board (no interactivity) for dashboard previews
function miniBoardHtml(fen, color = 'w', mv = null) { // mv: { from, to, cls } → highlight the move and put its badge (!!, !, ?) on the square
  const pm = {}; fen.split(' ')[0].split('/').forEach((row, ri) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { pm['abcdefgh'[f] + (8 - ri)] = ch; f++; } } });
  let h = '';
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const sq = color === 'w' ? 'abcdefgh'[c] + (8 - r) : 'abcdefgh'[7 - c] + (r + 1);
    const f = sq.charCodeAt(0) - 97, rk = +sq[1];
    const p = pm[sq];
    const hl = mv && (sq === mv.from || sq === mv.to) ? ' mbhl' : '';
    h += `<div class="sq ${((f + rk) % 2 ? 'd' : 'l')}${hl}">${p ? `<span class="pc ${p === p.toUpperCase() ? 'w' : 'b'}">${GLYPH[p.toLowerCase()]}</span>` : ''}${mv?.cls && sq === mv.to ? `<span class="mbic rv-ic ${mv.cls}">${CLS[mv.cls].icon}</span>` : ''}</div>`;
  }
  return `<div class="board minib" style="--bs:120px;width:120px;height:120px">${h}</div>`;
}
// one trap per day, picked by date from the traps in your files (featured files as fallback)
function trapOfDay() {
  const out = [];
  const collect = (tree, fileName) => { for (const n of Object.values(tree.nodes)) if (n.auto?.trap) out.push({ fen: n.fen, text: n.auto.trap, san: n.san, uci: n.uci, prevFen: n.parent ? tree.nodes[n.parent].fen : null, fileName }); };
  for (const f of Store.data.files) collect(f.tree, f.name);
  if (!out.length) for (const F0 of FEATURED) { const t = featuredTree(F0); collect(t.tree, F0.name); }
  if (!out.length) return null;
  return out[Math.floor(Date.now() / DAY) % out.length];
}

// ===================================================================
// Home dashboard
// ===================================================================
const Home = {
  init() { },
  onShow() {
    const v = $('#v-home'); const F = Store.data.files; const st = streakInfo();
    const stats = awake(F).map(f => ({ f, s: drillStats(f) }));
    const dueAll = stats.reduce((a, x) => a + x.s.reviewDue, 0), newAll = stats.reduce((a, x) => a + (x.s.due - x.s.reviewDue), 0);
    const G = filteredGames(); const recent = G.slice(0, 12);
    // rating chart: its own small time picker (1M · 3M · 1Y · All); time control follows the sidebar
    const rT = Store.S.homeRatT || '3'; const rCut = rT === 'all' ? 0 : Date.now() - (+rT) * 30.44 * DAY; const tcF = Store.S.myTc;
    const rated = Store.data.games.filter(g => g.end && g.end >= rCut && (tcF === 'all' || !tcF || g.tc === tcF)).sort((a, b) => a.end - b.end).map(g => +(g.my === 'w' ? g.wr : g.br)).filter(x => x > 0);
    const rDelta = rated.length > 1 ? rated[rated.length - 1] - rated[0] : null;
    const lastRating = rated.length ? rated[rated.length - 1] : null;
    const spark = rated.length > 2 ? (() => { const mn = Math.min(...rated), mx = Math.max(...rated), W = 260, H = 50; const pts = rated.map((r, i) => `${(i / (rated.length - 1) * W).toFixed(1)},${(H - (r - mn) / Math.max(1, mx - mn) * (H - 6) - 3).toFixed(1)}`).join(' '); return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:56px"><polyline points="${pts}" fill="none" stroke="#6aa9ff" stroke-width="2"/></svg><div class="small muted">Rating over ${{ '1': 'the last month', '3': 'the last 3 months', '12': 'the last year', all: 'all time' }[rT]} (${rated.length} games): ${rated[0]} → <b style="color:var(--text)">${rated[rated.length - 1]}</b></div>`; })() : '<div class="small muted">Load your Chess.com games to see your rating trend.</div>';
    const lb = Store.S.lastBackup || 0; const needBk = F.length && Date.now() - lb > 7 * DAY;
    const last = Store.S.lastDrill && F.some(f => f.id === Store.S.lastDrill.fileId) ? Store.S.lastDrill : null;
    const nbAll = Notebook.list().filter(x => !x.mastered).sort((a, b) => (b.added || 0) - (a.added || 0));
    const nbDue = Notebook.due().length;
    // slim hero greeting (time of day) — no big board photo
    const hr = new Date().getHours();
    const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    // stat strip — real values only: streak, moves due, latest Chess.com rating
    const prog = Store.data.progress || {};
    const days7 = []; for (let i = 6; i >= 0; i--) { const d = todayStr(new Date(Date.now() - i * DAY)); days7.push(prog[d]?.ok || 0); }
    const maxOk = Math.max(1, ...days7);
    const streakBars = days7.map(n => `<i style="height:${Math.max(8, Math.round(n / maxOk * 100))}%"></i>`).join('');
    let pickup = '';
    if (last) {
      const lf = F.find(f => f.id === last.fileId);
      const lst = drillStats(lf);
      const pct = lst.moves ? Math.round(lst.learned / lst.moves * 100) : 0;
      const startFen = lf.tree.nodes[fileStart(lf)]?.fen || START;
      pickup = `<div class="card"><h3>▶ Pick up where you left off</h3>
      <div class="pickup">${miniBoardHtml(startFen, lf.color)}<div class="pk-tx"><div class="nm">${esc(last.name)}</div>
      <div class="seg" style="margin:8px 0 4px"><i class="g" style="width:${pct}%"></i><i class="y" style="width:0%"></i></div>
      <div class="small muted">${pct}% learned · ${lst.due} due</div>
      <div class="row" style="margin-top:10px"><button class="primary" id="hm-cont">▶ Continue</button></div></div></div></div>`;
    }
    const pickupSlot = pickup;
    const statStrip = `<div class="stat-strip${pickupSlot ? '' : ' two'}">
      <div class="card stat-card"><h3>🔥 Streak</h3><div class="num">${st.count ? st.count : '—'}</div><div class="lbl">${st.count ? `day streak${st.best ? ' · best ' + st.best : ''}` : 'no streak yet — drill today to start one'}</div><div class="stat-mini">${streakBars}</div><div class="small muted">Drills done, last 7 days</div></div>
      <div class="card stat-card"><h3>⭐ Rating</h3><div class="num">${lastRating ? lastRating.toLocaleString() : '—'}</div><div class="lbl">${lastRating ? `latest Chess.com rating${rDelta ? ` · <span style="color:${rDelta > 0 ? 'var(--good)' : 'var(--blun)'}">${rDelta > 0 ? '+' : ''}${rDelta}</span>` : ''}` : 'no games loaded yet'}</div><div class="spark">${spark}</div><div class="rt-seg">${[['1', '1M'], ['3', '3M'], ['12', '1Y'], ['all', 'All']].map(([v, t]) => `<button data-rt="${v}" class="${rT === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      ${pickupSlot}
    </div>`;
    const nbCard = nbAll.length ? `<div class="card"><h3>📓 Mistake notebook <span class="sp"></span><button class="small primary" id="hm-nball">Practice${nbDue ? ` (${nbDue} due)` : ''}</button></h3>
      <div class="nb-grid">${nbAll.slice(0, 4).map(e => {
        const ans = Drill.nbAnswer(e); const num = fullmove(e.fen) + (e.color === 'w' ? '.' : '…');
        const src = e.src === 'review' || e.src === 'endgame' ? `from your game${e.from ? ' vs ' + esc(e.from) : ''}` : `drilling ${esc(e.from || 'a file')}`;
        return `<div class="nb-item" data-nb="${e.id}">${miniBoardHtml(e.fen, e.color)}<div class="nb-tx"><div><b>${num} ${esc(e.played || '')}</b> — best is <b>${esc(ans.san)}</b></div><div class="small muted">${src}</div><div class="small muted">Tap to practice</div></div></div>`;
      }).join('')}</div>
      ${nbAll.length > 4 ? `<div class="small muted" style="margin-top:8px">+ ${nbAll.length - 4} more in the notebook</div>` : ''}</div>`
      : `<div class="card"><h3>📓 Mistake notebook</h3><div class="small">No mistakes saved yet. Run a <b>📊 Game Review</b> on one of your games — your errors land here automatically, ready to practice.</div><div class="row" style="margin-top:8px"><button class="small primary" id="hm-nbfb">Review a game</button></div></div>`;
    v.innerHTML = `<div class="side" style="max-width:1150px;flex:1 1 100%">
      ${needBk ? `<div class="card" style="border-color:#4a5a7a"><div class="row"><div style="flex:1" class="small">💾 <b>${lb ? `Last backup ${Math.floor((Date.now() - lb) / DAY)} days ago.` : 'No backup yet.'}</b> Your files only live in this browser — a backup protects them and lets you use them on your other devices.</div><button class="small primary" id="hm-bk">Download backup</button></div></div>` : ''}
      <div class="card slim-hero"><div class="greet"><h2>${greet}${userName() ? ', ' + esc(userName()) : ''}</h2><div class="sub">Your next game starts here.</div></div><button class="primary" id="hm-hero-train" ${F.length ? '' : 'disabled'}>▶ Continue training</button></div>
      ${statStrip}
      ${nbCard}
      <div class="card"><h3>📈 Progress <span class="sp"></span><select class="small" id="hm-pf"><option value="">All files</option>${F.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select><select class="small" id="hm-pr"><option value="14">2 weeks</option><option value="30" selected>30 days</option><option value="90">90 days</option></select></h3><div id="hm-prog"></div></div>
      <details class="card howto" ${Store.S.howtoOpen ? 'open' : ''}><summary><b>❓ How to use Opening Lab</b> <span class="muted small">— a guide to every feature (click to open)</span></summary>
        <input type="text" id="hm-hsearch" placeholder="Search the guide… e.g. drill, premove, backup" style="width:100%;margin:10px 0 4px">
        <div id="hm-howto">${HOWTO.map(([t, b]) => `<details class="hsec"><summary>${t}</summary><div class="small">${b}</div></details>`).join('')}</div>
      </details>
      <div class="card"><h3>Recent games</h3>
        <div class="row" style="margin-top:8px;gap:3px">${recent.map(g => `<span class="res ${g.res}" title="${esc(g.opening)} — ${g.my === 'w' ? g.black : g.white}">${g.res}</span>`).join('') || '<span class="small muted">No games yet</span>'}</div></div>
    </div>`;
    $$('[data-rt]', v).forEach(b => b.onclick = () => { Store.S.homeRatT = b.dataset.rt; Store.save(); this.onShow(); });
    const heroBtn = $('#hm-hero-train'); if (heroBtn) heroBtn.onclick = () => Drill.startDaily();
    $('#v-home details.howto').ontoggle = e => { Store.S.howtoOpen = e.target.open; Store.save(); };
    $('#hm-hsearch').oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('#hm-howto .hsec').forEach(d => { const hit = !q || d.textContent.toLowerCase().includes(q); d.style.display = hit ? '' : 'none'; d.open = !!q && hit; }); };
    if ($('#hm-bk')) $('#hm-bk').onclick = () => saveBackup();
    const drawP = () => { $('#hm-prog').innerHTML = progressChart($('#hm-pf').value || null, +$('#hm-pr').value); };
    $('#hm-pf').onchange = drawP; $('#hm-pr').onchange = drawP; drawP();
    if ($('#hm-nball')) $('#hm-nball').onclick = () => Drill.startNotebook();
    if ($('#hm-nbfb')) $('#hm-nbfb').onclick = () => switchView('games');
    $$('[data-nb]', v).forEach(b => b.onclick = () => Drill.startNotebookEntry(b.dataset.nb));
    if ($('#hm-cont')) $('#hm-cont').onclick = () => { Drill.selectFile(last.fileId); switchView('drill'); Drill.start(); };
  },
  onHide() { },
};

// ===================================================================
// Settings
// ===================================================================
function openSettings() {
  const S = Store.S;
  modal('Settings', `
    <h3 style="margin:0 0 4px;font-size:13px;color:var(--muted)">LICHESS OPENING EXPLORER</h3>
    <div class="small">Lichess requires a free personal token for the explorer.
      <ol style="margin:6px 0;padding-left:18px"><li>Log in to Lichess (or make a free account).</li>
      <li>Open <a href="https://lichess.org/account/oauth/token/create?scopes[]=study:read&scopes[]=study:write&description=Opening+Lab" target="_blank" rel="noopener">lichess.org/account/oauth/token/create</a> — the two Study boxes come pre-ticked (needed only to publish files to your Lichess studies) — and press Create.</li>
      <li>Copy the token (starts with <code>lip_</code>) and paste it here.</li></ol>
      <span class="muted">It's stored only in this browser.</span></div>
    <label>Lichess token</label><input type="password" id="st-tok" value="${esc(S.lichessToken)}" placeholder="lip_…">
    <div class="row" style="margin-top:6px;display:none" title="hidden until the Lichess OAuth app is registered (Dec 24)"><button class="small primary" id="st-li">🔗 Connect Lichess</button><span class="small muted" id="st-li-st">${S.lichessToken ? 'Connected — token saved' : 'Or connect with one click instead of pasting a token'}</span></div>
    <label>Explorer: player ratings (Lichess database)</label>
    <div class="row">${[400, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500].map(r => `<label class="small"><input type="checkbox" class="st-r" value="${r}" ${S.ratings.includes(r) ? 'checked' : ''}> ${r}+</label>`).join('')}</div>
    <label>Explorer: speeds</label>
    <div class="row">${['bullet', 'blitz', 'rapid', 'classical', 'correspondence'].map(s => `<label class="small"><input type="checkbox" class="st-s" value="${s}" ${S.speeds.includes(s) ? 'checked' : ''}> ${s}</label>`).join('')}</div>
    <h3 style="margin:16px 0 4px;font-size:13px;color:var(--muted)">LOOK & SOUND</h3>
    <div class="row"><label class="small"><input type="checkbox" id="st-snd" ${S.sound !== false ? 'checked' : ''}> Sounds</label>
      <span class="small muted">Board</span><select id="st-theme">${Object.entries(THEMES).map(([k, t]) => `<option value="${k}" ${S.theme === k ? 'selected' : ''}>${t.name}</option>`).join('')}</select>
      <span class="small muted">Pieces</span><select id="st-pcs">${Object.entries(PIECE_STYLES).map(([k, n]) => `<option value="${k}" ${S.pieces === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <label class="small"><input type="checkbox" id="st-sync" ${S.autoSync !== false ? 'checked' : ''}> Auto-sync new Chess.com games when the app opens</label>
    <label class="small"><input type="checkbox" id="st-notes" ${S.showNotes ? 'checked' : ''}> Always show the notes box in Repertoire (otherwise it opens with ✎ Add note, or on moves that have a note)</label>
    <h3 style="margin:16px 0 4px;font-size:13px;color:var(--muted)">ENGINE</h3>
    <label>Live analysis panel stops at depth (higher = more accurate, but keeps your computer busy longer)</label>
    <select id="st-ldep"><option value="18" ${S.liveDepth == 18 ? 'selected' : ''}>18 — lightest</option><option value="22" ${(S.liveDepth || 22) == 22 ? 'selected' : ''}>22 — recommended</option><option value="26" ${S.liveDepth == 26 ? 'selected' : ''}>26</option><option value="30" ${S.liveDepth == 30 ? 'selected' : ''}>30 — heavy</option></select>
    <label>Stockfish 18 depth for move feedback and game reviews</label>
    <select id="st-dep"><option value="fast" ${S.depth === 'fast' ? 'selected' : ''}>Fast — depth 16 (~0.2 s/move)</option><option value="normal" ${S.depth === 'normal' ? 'selected' : ''}>Accurate — depth 20 (~0.5–1.5 s/move)</option><option value="deep" ${S.depth === 'deep' ? 'selected' : ''}>Deep — depth 24 (~2–5 s/move)</option><option value="max" ${S.depth === 'max' ? 'selected' : ''}>Maximum — depth 28 (~10 s+/move)</option></select>
    <label>Chess.com username</label><input type="text" id="st-cc" value="${esc(S.chesscomUser)}">
    <h3 style="margin:16px 0 4px;font-size:13px;color:var(--muted)">BACKUP</h3>
    <div class="small muted">Everything lives in this browser. To use it on another device (iPad, phone, another computer): <b>Download backup</b> → save it to iCloud Drive or Google Drive → on the other device open the app and <b>Restore</b> it (or just drag the file onto the page). Backups include files, drill progress, notebook, saved games and streak.</div>
    <div class="row" style="margin-top:6px"><button class="small" id="st-bk">⬇ Download backup</button><button class="small" id="st-cp">Copy backup</button><label class="small">Restore: <input type="file" id="st-rs" accept=".json"></label></div>`,
    [{ label: 'Cancel' }, {
      label: 'Save', cls: 'primary', onClick: box => {
        S.lichessToken = $('#st-tok', box).value.trim(); S.depth = $('#st-dep', box).value; S.liveDepth = +$('#st-ldep', box).value; S.sound = $('#st-snd', box).checked; S.theme = $('#st-theme', box).value; S.pieces = $('#st-pcs', box).value; S.autoSync = $('#st-sync', box).checked; S.showNotes = $('#st-notes', box).checked; if (Cur === 'rep') Rep.renderAll(); applyLook(); { const nu = $('#st-cc', box).value.trim(); const ch = nu.toLowerCase() !== (S.chesscomUser || '').toLowerCase(); S.chesscomUser = nu; if (ch && nu) setTimeout(() => { syncFeatured(); syncGames({ force: true }); }, 50); }
        const r = $$('.st-r', box).filter(x => x.checked).map(x => +x.value); if (r.length) S.ratings = r;
        const s = $$('.st-s', box).filter(x => x.checked).map(x => x.value); if (s.length) S.speeds = s;
        exCache.clear(); Store.save(); toast('Settings saved'); Views[Cur].onShow?.();
      }
    }]);
  $('#st-li').onclick = () => lichessConnect();
  $('#st-bk').onclick = () => saveBackup();
  $('#st-cp').onclick = () => copyText(backupJson());
  $('#st-rs').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (await restoreBackup(await f.text())) $('#modal').classList.remove('on'); };
}
// ---- backups: the way to move everything (files, drill progress, notebook, streak) between devices ----
function backupJson() {
  const D = Store.data;
  return JSON.stringify({ app: 'OpeningLab', v: 2, saved: new Date().toISOString(), files: D.files, notebook: D.notebook || [], savedGames: D.savedGames || [], dismissedPrep: D.dismissedPrep || [], progress: D.progress || {}, streak: D.streak || null, settings: { ...Store.S, lichessToken: '' } });
}
function saveBackup() {
  download(`opening-lab-backup-${todayStr()}.json`, backupJson(), 'application/json');
  Store.S.lastBackup = Date.now(); Store.save(); toast('Backup saved to your Downloads — move it to iCloud Drive / Google Drive to use it on another device', 5000);
  if (Cur === 'home') Home.onShow();
}
async function restoreBackup(text) {
  let j; try { j = JSON.parse(text); if (j.app !== 'OpeningLab' || !Array.isArray(j.files)) throw 0; } catch (e) { toast('That is not an Opening Lab backup file'); return false; }
  const ok = await modal('Restore backup', `<p>Backup from <b>${esc(new Date(j.saved).toLocaleString())}</b>: ${j.files.length} files${j.notebook?.length ? `, ${j.notebook.length} notebook positions` : ''}${j.savedGames?.length ? `, ${j.savedGames.length} saved games` : ''}.</p>
    <p class="small muted">Files that exist in both places are replaced by the backup's version (including drill progress). Files only on this device are kept. Notebook, progress history and streak are merged.</p>`,
    [{ label: 'Cancel', value: 0 }, { label: 'Restore', cls: 'primary', value: 1 }]);
  if (!ok) return false;
  const D = Store.data; let n = 0;
  for (const x of j.files) { const i = D.files.findIndex(y => y.id === x.id); if (i >= 0) D.files[i] = x; else D.files.push(x); n++; }
  // drop untouched preloaded copies that the backup already has (same name & color)
  const untouched = f => f.featId != null && !Object.values(f.tree.nodes).some(nd => nd.srs);
  D.files = D.files.filter(f => !(untouched(f) && !j.files.some(x => x.id === f.id) && j.files.some(x => x.name === f.name && x.color === f.color)));
  const nb = D.notebook ||= []; for (const e of j.notebook || []) { const i = nb.findIndex(y => y.id === e.id); if (i >= 0) { if ((e.due || 0) > (nb[i].due || 0)) nb[i] = e; } else nb.push(e); }
  const sg = D.savedGames ||= []; for (const e of j.savedGames || []) { if (!sg.some(y => y.id === e.id)) sg.push(e); }
  const dp = D.dismissedPrep ||= []; for (const k of j.dismissedPrep || []) { if (!dp.includes(k)) dp.push(k); }
  const P = D.progress ||= {}; for (const [d, e] of Object.entries(j.progress || {})) { const c = P[d]; if (!c) P[d] = e; else { c.ok = Math.max(c.ok, e.ok); c.bad = Math.max(c.bad, e.bad); c.files = { ...e.files, ...c.files }; } }
  if (j.streak && (!D.streak || (j.streak.last || '') > (D.streak.last || ''))) D.streak = j.streak;
  D.seeded = true; Store.save(); toast(`Restored ${n} files`); Rep.fileId = D.files[0]?.id; Views[Cur].onShow?.();
  return true;
}
// drop a backup file anywhere on the page to restore it
window.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async e => { const f = e.dataTransfer?.files?.[0]; if (!f || !/\.json$/i.test(f.name)) return; e.preventDefault(); restoreBackup(await f.text()); });

// ===================================================================
// Shell
// ===================================================================

// ===================================================================
// VIEW: Scout — prepare for a specific opponent from their public games
// ===================================================================
const Scout = {
  data: null, busy: false,
  init() {
    const S = Store.S;
    $('#v-scout').innerHTML = `<div class="side" style="max-width:1150px;flex:1 1 100%">
      <div class="card"><h3>🔍 Scout an opponent</h3>
        <div class="small muted" style="margin-bottom:8px">Enter your next opponent's username. The app reads their recent public games and shows which openings they play, where they leave <i>your</i> files (so you know what to prepare), and lets you drill the lines they're likely to play against you.</div>
        <div class="row"><input type="text" id="sc-user" placeholder="Opponent's username" style="width:200px" value="${esc(S.scoutUser || '')}">
          <select id="sc-site"><option value="chesscom">Chess.com</option><option value="lichess">Lichess</option></select>
          <select id="sc-per"><option value="1">Last month</option><option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option></select>
          <select id="sc-tc"><option value="">All time controls</option><option>bullet</option><option>blitz</option><option>rapid</option><option>daily</option><option>classical</option></select>
          <button class="primary" id="sc-go">🔍 Scout</button><span class="small muted" id="sc-st"></span></div>
      </div>
      <div id="sc-out"></div></div>`;
    $('#sc-site').value = S.scoutSite || 'chesscom'; $('#sc-per').value = S.scoutPer || '3';
    $('#sc-go').onclick = () => this.run();
    $('#sc-user').onkeydown = e => { if (e.key === 'Enter') this.run(); };
  },
  onShow() { if (this.data) this.render(); },
  async run() {
    if (this.busy) return;
    const user = $('#sc-user').value.trim(); if (!user) { toast("Enter your opponent's username"); return; }
    const site = $('#sc-site').value, per = +$('#sc-per').value, tc = $('#sc-tc').value;
    Store.S.scoutUser = user; Store.S.scoutSite = site; Store.S.scoutPer = String(per); Store.save();
    const st = $('#sc-st'); this.busy = true;
    try {
      const games = site === 'lichess' ? await this.fromLichess(user, per, st) : await this.fromChesscom(user, per, st);
      const use = games.filter(g => !tc || g.tc === tc).slice(0, 600);
      if (!use.length) throw new Error(games.length ? 'No games with that time control in this period' : 'No games found in this period');
      st.innerHTML = '<span class="spin"></span> Comparing with your files…';
      const idx = { w: await indexGames(use.filter(g => g.my === 'w')), b: await indexGames(use.filter(g => g.my === 'b')) };
      this.data = { user, site, games: use, idx, at: Date.now() };
      st.textContent = `${use.length} games read.`; this.render();
    } catch (e) { st.innerHTML = `<span style="color:var(--blun)">${esc(e.message === 'Failed to fetch' ? 'Could not reach ' + (site === 'lichess' ? 'Lichess' : 'Chess.com') + ' — check your connection' : e.message)}</span>`; }
    this.busy = false;
  },
  async fromChesscom(user, per, st) {
    st.innerHTML = '<span class="spin"></span> Finding their games…';
    const r = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`);
    if (r.status === 404) throw new Error('No Chess.com player called "' + user + '"'); if (!r.ok) throw new Error('Chess.com returned ' + r.status);
    const arch = (await r.json()).archives.slice(-per); const out = [];
    for (let i = arch.length - 1; i >= 0; i--) {
      st.innerHTML = `<span class="spin"></span> Reading month ${arch.length - i}/${arch.length}…`;
      const rr = await fetch(arch[i]); if (!rr.ok) continue;
      for (const g of (await rr.json()).games || []) { if (g.rules !== 'chess' || !g.pgn || g.initial_setup && !g.initial_setup.startsWith('rnbqkbnr/pppppppp')) continue; const x = Games.fromChesscom(g, user); if (x) { x.id = 'sc:' + x.id; out.push(x); } }
    }
    return out.sort((a, b) => b.end - a.end);
  },
  async fromLichess(user, per, st) {
    st.innerHTML = '<span class="spin"></span> Reading their Lichess games…';
    const since = Date.now() - per * 30.5 * 864e5;
    const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=400&since=${Math.round(since)}&opening=true&clocks=false&evals=false&variant=standard`, { headers: { Accept: 'application/x-chess-pgn' } });
    if (r.status === 404) throw new Error('No Lichess player called "' + user + '"'); if (!r.ok) throw new Error('Lichess returned ' + r.status);
    const t = await r.text(); const out = []; const u = user.toLowerCase();
    for (const p of t.split(/\n\s*\n(?=\s*\[Event)/).map(x => x.trim()).filter(Boolean)) {
      const H = {}; for (const m of p.matchAll(/\[(\w+) "([^"]*)"\]/g)) H[m[1]] = m[2];
      if (H.Variant && H.Variant !== 'Standard') continue;
      const my = (H.White || '').toLowerCase() === u ? 'w' : (H.Black || '').toLowerCase() === u ? 'b' : null; if (!my) continue;
      const res = H.Result === '1/2-1/2' ? 'D' : (H.Result === '1-0') === (my === 'w') ? 'W' : 'L';
      const tc = (/(bullet|blitz|rapid|classical|correspondence)/i.exec(H.Event || '') || [])[1]?.toLowerCase().replace('correspondence', 'daily') || '';
      out.push({ id: 'sc:' + (H.Site || uid()), url: H.Site, pgn: p, my, res, end: Date.parse((H.UTCDate || H.Date || '').replace(/\./g, '-')) || 0, tc, white: H.White, black: H.Black, opening: H.Opening || openingName('', p) });
    }
    return out;
  },
  // walk your files: at every position where it's their move and they've been there, what did they play that your file doesn't cover?
  analyze() {
    const D = this.data; if (D.rep && D.repSig === repSig()) return D.rep;
    const res = {};
    for (const c of ['w', 'b']) {
      const o = c === 'w' ? 'b' : 'w', idx = D.idx[o];
      const gaps = new Map(), seen = new Set(); let reached = 0, covered = 0, deepest = 0;
      for (const f of Store.data.files.filter(f => f.color === c)) for (const n of Object.values(f.tree.nodes)) {
        if (stm(n.fen) !== o) continue; const k = fenKey(n.fen); const rec = idx.get(k); if (!rec) continue;
        if (seen.has(k)) continue; seen.add(k);
        // covered if ANY of your files of this color has the move here (or in the line this position transposes into)
        const have = new Set(repMovesAt(n.fen, c).moves.map(m => m.san));
        for (const h of (repIndex().get(k) || []).filter(h => h.file.color === c)) { const tw = twinOf(h.file.tree, h.node.id); if (tw) for (const x of h.file.tree.nodes[tw].children) have.add(h.file.tree.nodes[x].san); }
        const fl = filesAt(n.fen, c);
        const ply = pathTo(f.tree, n.id).length - 1; reached++;
        for (const m of rec.values()) {
          const cnt = m.white + m.draws + m.black;
          if (have.has(m.san)) { covered += cnt; deepest = Math.max(deepest, ply + 1); continue; }
          const g = gaps.get(k + m.san) || { fen: n.fen, played: m.san, n: 0, sc: 0, files: [], expected: [...have], ucis: pathTo(f.tree, n.id).slice(1).map(x => x.uci).concat(m.uci), ply };
          g.files = fl; g.n = cnt; g.sc = o === 'w' ? m.white + m.draws / 2 : m.black + m.draws / 2;
          gaps.set(k + m.san, g);
        }
      }
      res[c] = { games: D.games.filter(g => g.my === o).length, reached, covered, deepest: Math.ceil(deepest / 2), gaps: [...gaps.values()].sort((a, b) => b.n - a.n || a.ply - b.ply) };
    }
    D.rep = res; D.repSig = repSig(); return res;
  },
  openings(color) {
    const m = new Map();
    for (const g of this.data.games.filter(g => g.my === color)) { const f = openingFamily(g.opening).fam; const e = m.get(f) || { name: f, n: 0, W: 0, D: 0, L: 0, ids: [] }; e.n++; e[g.res]++; e.ids.push(g.id); m.set(f, e); }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 9);
  },
  render() {
    const D = this.data, el = $('#sc-out'); if (!D) return;
    const A = this.analyze(); const nW = D.games.filter(g => g.my === 'w').length, nB = D.games.length - nW;
    const sc = gs => { const n = gs.length; return n ? Math.round(gs.reduce((a, g) => a + (g.res === 'W' ? 1 : g.res === 'D' ? .5 : 0), 0) / n * 100) : 0; };
    const opBox = (e, col) => `<div class="dr-opt wk"><span class="dr-t" title="${esc(e.name)}">${esc(e.name)}</span><span class="dr-d">${e.n} game${e.n === 1 ? '' : 's'} · they score <b>${Math.round((e.W + e.D / 2) / e.n * 100)}%</b> (${e.W}W ${e.D}D ${e.L}L)</span></div>`;
    const gapBox = (e, c, i) => { const line = movesText(e.ucis.reduce((a, u, k) => { const sn = tryMove(k ? a.fen : START, u); a.sans.push(sn?.san || u); a.fen = sn?.fen; return a; }, { sans: [], fen: START }).sans);
      return `<div class="dr-opt wk f${c}"><span class="dr-t">${esc(e.played)} <span class="small muted" style="font-weight:400">— ${e.n}× in their games</span></span>
        <span class="dr-d wk-line">${esc(line)}</span>
        <span class="dr-d">Your file${e.files?.length > 1 ? 's' : ''} ${esc((e.files || []).slice(0, 2).join(', '))} ${e.expected?.length ? `expect <b>${e.expected.map(esc).join(' / ')}</b>` : ''}</span>
        <span class="dr-d">They scored ${Math.round(e.sc / e.n * 100)}% with it</span>
        <span class="wk-btns"><button class="small primary" data-sg="${c}:${i}">+ Prepare in file</button><button class="small" data-sa="${c}:${i}">Analyze</button></span></div>`; };
    const side = c => { const a = A[c]; const opp = c === 'w' ? 'b' : 'w'; const ops = this.openings(opp); const hasF = Store.data.files.some(f => f.color === c);
      return `<div class="card"><h3>${c === 'w' ? '♔ When you are White' : '♚ When you are Black'} <span class="sp"></span><span class="small muted" style="text-transform:none;letter-spacing:0">they had ${opp === 'w' ? 'White' : 'Black'} in ${a.games} games${a.games ? ` · scored ${sc(D.games.filter(g => g.my === opp))}%` : ''}</span></h3>
        ${a.games ? `<div class="dr-gl small muted">What they play</div><div class="dr-grid wk-grid">${ops.map(e => opBox(e, opp)).join('')}</div>
        <div class="dr-gl small muted">Against your files</div>
        ${!hasF ? `<div class="small muted">You have no ${c === 'w' ? 'White' : 'Black'} files yet.</div>` : `<div class="small" style="margin-bottom:6px">${a.reached ? `Their games reach <b>${a.reached}</b> position${a.reached === 1 ? '' : 's'} in your ${c === 'w' ? 'White' : 'Black'} files where it's their move${a.covered ? ` — ${a.covered}× they played a move you've prepared (deepest: move ${a.deepest})` : ''}.` : `Their games never reach a position in your ${c === 'w' ? 'White' : 'Black'} files where it's their move.`}</div>
        ${a.gaps.length ? `<div class="small muted" style="margin-bottom:6px">Their moves your files don't cover yet (most played first):</div><div class="dr-grid wk-grid">${a.gaps.slice(0, 9).map((e, i) => gapBox(e, c, i)).join('')}</div>` : (a.reached ? '<div class="small" style="color:var(--good)">✓ Everything they play in your lines is already in your files.</div>' : '')}`}` : '<div class="small muted">No games with this color.</div>'}
      </div>`; };
    const lines = this.lineCount();
    el.innerHTML = `<div class="card"><h3>📋 ${esc(D.user)} <span class="small muted" style="text-transform:none;letter-spacing:0">${D.site === 'lichess' ? 'Lichess' : 'Chess.com'} · ${D.games.length} games (${nW} as White, ${nB} as Black) · scored ${sc(D.games)}%</span><span class="sp"></span>
      <button class="small primary" id="sc-drill" ${lines ? '' : 'disabled'}>🎯 Drill my lines they play (${lines})</button></h3>
      <div class="small muted">The drill picks the lines of your files that ${esc(D.user)} actually reaches in their games — most-played first. Each uncovered move below opens right in your file with <b>+ Prepare in file</b>.</div></div>
      ${side('w')}${side('b')}`;
    $('#sc-drill').onclick = () => { Drill.sel = 'scout'; Drill.stop(); Drill.f = null; switchView('drill'); Drill.start(); };
    $$('[data-sg]', el).forEach(b => b.onclick = () => { const [c, i] = b.dataset.sg.split(':'); this.prepare(A[c].gaps[+i], c); });
    $$('[data-sa]', el).forEach(b => b.onclick = () => { const [c, i] = b.dataset.sa.split(':'); const e = A[c].gaps[+i]; Ana.loadMoves(START, e.ucis, null, c); Ana.openName = null; Ana.nodeId = mainEnd(Ana.tree, 'root'); Ana.board.setOrientation(c); switchView('ana'); });
  },
  // open your file at the position where they leave your prep, with their move added so you can prepare your answer
  prepare(e, c) {
    const hit = (repIndex().get(fenKey(e.fen)) || []).find(h => h.file.color === c); if (!hit) { toast('Position not found in your files'); return; }
    const f = hit.file; const id = addChild(f.tree, hit.node.id, tryMove(e.fen, e.played)?.uci || e.played); if (!id) return;
    Store.save(); Rep.fileId = f.id; Rep.nodeId = id; switchView('rep'); Rep.renderAll(); toast(`Added ${e.played} to "${f.name}" — now add your answer`);
  },
  // how many moves of this line the opponent's games follow
  depthReached(f, line) {
    const idx = this.data?.idx?.[f.color === 'w' ? 'b' : 'w']; if (!idx) return 0; let k = 1;
    for (; k < line.length; k++) { const n = f.tree.nodes[line[k]]; const rec = idx.get(fenKey(f.tree.nodes[n.parent].fen)); if (!rec || !rec.get(n.san)) break; }
    return k - 1;
  },
  items() {
    const out = []; if (!this.data) return out;
    const opp = c => this.data.games.some(g => g.my !== c);
    for (const f of Store.data.files) {
      if (!opp(f.color)) continue; const sid = fileStart(f); const prefix = pathTo(f.tree, sid).map(n => n.id).slice(0, -1);
      for (const l of drillLines(f.tree, sid)) { const full = [...prefix, ...l]; const d = this.depthReached(f, full); if (d < 3) continue; if (!userNodesOfLine(f, full, prefix.length).length) continue; out.push({ f, l: full, pre: prefix.length, gw: Math.min(10, d) }); }
    }
    return out;
  },
  lineCount() { return this.items().length; },
};
// ===================================================================
// Insights: play-style analysis of your games (you vs your opponents at your rating = "peers")
// Needs an engine pass over each game; a background queue reviews them at a fast depth while this tab is open.
// Stored compactly in Store.data.gstats[gameId] = { h, d, e0, m: [[cls, acc, evalAfterCp, best?, bestSan?], …], mt: [plies where the mover had a forced mate] }
// ===================================================================
const CLS_KEYS = ['brilliant', 'great', 'book', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const _fullGames = new Map();
function fullGame(g) {
  let r = _fullGames.get(g._src || g.id); if (r) return r; // _src: the same game seen from the other side (Insights peers)
  const body = g.pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^()]*\)/g, ' ').replace(/\$\d+/g, ' ');
  const toks = body.split(/\s+/).map(t => t.replace(/^\d+\.+/, '')).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
  let start = START; const fm = g.pgn.match(/\[FEN "([^"]+)"\]/); if (fm) start = fm[1];
  const c = new Chess(start); const fens = [c.fen()], sans = [], ucis = [];
  for (const t of toks) { let m; try { m = c.move(t); } catch (e) { break; } if (!m) break; sans.push(m.san); ucis.push(m.from + m.to + (m.promotion || '')); fens.push(c.fen()); }
  r = { fens, sans, ucis }; _fullGames.set(g._src || g.id, r); return r;
}
const clipCp = v => Math.max(-10000, Math.min(10000, Math.round(v))); // keeps mate scores (±9990) so missed mates can be told apart
function gstat(g) {
  const S = (Store.data.gstats ||= {}); const x = S[g.id] ?? (g._src ? S[g._src] : undefined); // _src: the same game seen from the other side
  if (x && x.h === strHash(g.pgn) && (x.v >= 8 || (x.fromReview && x.cal === 3))) return x; // v8: Dec 22 calibration (Mistake/Blunder cut-offs, Brilliant gap, accuracy) // v6: stricter Brilliant (no follow-ups to an unsound offer) // v2 added only-move moments, v3 the stricter accuracy
  // a full Game Review saved on a ⭐ game counts too
  const sg = (Store.data.savedGames || []).find(y => y.id === g.id); const R = sg?.review;
  if (R?.v === 1 && R.cal === 3 && R.h === strHash(sg.pgn || '') && Array.isArray(R.moves) && R.moves.length) {
    const m = R.moves.map(v => { const a = [CLS_KEYS.indexOf(v.c), v.k ? null : v.a, clipCp(evalCp(v.e?.[1]))]; if (v.b && ['mistake', 'blunder', 'miss'].includes(v.c)) a.push(v.b, v.s || ''); return a; });
    const mt = []; R.moves.forEach((v, i) => { const l = v.e?.[0]; if (l?.mate != null && (i % 2 === 0 ? l.mate > 0 : l.mate < 0)) mt.push(i + 1); });
    return { h: strHash(g.pgn), d: R.depth || 18, e0: clipCp(evalCp(R.moves[0]?.e?.[0])), m, mt, fromReview: true, cal: 3 };
  }
  return null;
}
async function reviewForStats(g, depth, stop) {
  const P = fullGame(g); if (P.fens.length < 6) return null;
  const nodes = P.fens.map((fen, i) => ({ id: 'p' + i, fen, uci: i ? P.ucis[i - 1] : null, san: i ? P.sans[i - 1] : null }));
  const book = new Set();
  for (let i = 1; i < nodes.length && i <= 30; i++) { if (repMovesAt(nodes[i - 1].fen, null).moves.some(m => m.uci === nodes[i].uci) || isEcoBook(nodes[i].fen)) book.add(nodes[i].id); else break; }
  const ev = await RevPool.evalAll(nodes.map(n => n.fen), { depth, multipv: 2 }, () => { }, stop);
  if (stop()) return null; for (let i = 0; i < nodes.length; i++) if (!ev[i]) return null;
  const { info } = classifyGame(nodes, ev, book);
  const m = [], mt = [], om = [];
  for (let i = 1; i < nodes.length; i++) {
    const x = info.get('p' + i); if (!x) break;
    const a = [CLS_KEYS.indexOf(x.cls), x.accSkip ? null : Math.round(x.acc), clipCp(evalCp(ev[i].line))]; // null = doesn't count toward accuracy
    if (['mistake', 'blunder', 'miss'].includes(x.cls) && x.best) a.push(x.best, x.bestSan || ''); // both sides (v4: peers' missed tactics)
    m.push(a);
    const l = ev[i - 1].line; if (l?.mate != null && (x.col === 'w' ? l.mate > 0 : l.mate < 0)) mt.push(i);
    // only move: the best move keeps you in the game (win chance ≥ 30%) and the 2nd best is 20+ points worse
    const L = ev[i - 1].lines || [], sg = x.col === 'w' ? 1 : -1;
    if (L.length >= 2) { const w1 = winPct(sg * evalCp(L[0])), w2 = winPct(sg * evalCp(L[1])); if (w1 >= 30 && w1 - w2 >= 20) { const wa = winPct(sg * evalCp(ev[i].line)); om.push([i, nodes[i].uci === ev[i - 1].best || wa >= w1 - 5 ? 1 : 0]); } }
  }
  return { v: 8, h: strHash(g.pgn), d: depth, e0: clipCp(evalCp(ev[0].line)), m, mt, om };
}
// ---- the numbers ----
// opening of a game from its moves: the deepest position (up to move 20) that appears in the opening list.
// Position-based, so move-order tricks land in the right opening.
// ---- style match data (Insights → You play most like…), filled in from measured games (Dec 22) ----
let STYLE_T = [], PSTYLE = {}, STYLE_SPREAD = .5;
// measured Dec 22 at depth 10: 40 games each (Tal, Shirov, Alekhine, Topalov, Rapport, Nakamura, Polgár, Morphy, Kasparov,
// Mamedyarov, Firouzja, Nepomniachtchi), 10 each for the rest — blended with their reputation profile (more games = more weight)
STYLE_T = [{"lab": ["Calm", "Sharp"], "k": "game", "sd": 0.088, "club": 0.3404, "w": 2}, {"lab": ["Closed", "Open positions"], "k": "game", "sd": 0.0993, "club": 0, "w": 2}, {"lab": ["Rarely sacrifices", "Sacrifices (pieces & exchanges)"], "k": "peer", "sd": 0.4257, "club": 0, "w": 2}, {"lab": ["Quiet moves", "Captures & checks"], "k": "peer", "sd": 0.0183, "club": 0, "w": 1}, {"lab": ["Keeps queens on", "Trades queens"], "k": "game", "sd": 0.0973, "club": 0.25, "w": 1}, {"lab": ["Rarely gambits", "Gambits"], "k": "peer", "sd": 0.1208, "club": 0, "w": 1}, {"lab": ["King in centre / late", "Castles early"], "k": "peer", "sd": 0.1072, "club": 0, "w": 0.5}, {"lab": ["No pawn storms", "Pawn storms"], "k": "peer", "sd": 0.1523, "club": 0, "w": 1}, {"lab": ["Trades bishops for knights", "Keeps the bishops"], "k": "peer", "sd": 0.2065, "club": 0, "w": 0.5}, {"lab": ["Defends quietly", "Counterattacks when worse"], "k": "peer", "sd": 0.0781, "club": 0, "w": 1}, {"lab": ["Releases tension", "Keeps tension"], "k": "peer", "sd": 0.0669, "club": 0, "w": 0.5}];
PSTYLE = {"Mikhail Tal": ["sacrifices and wild, sharp attacks", [0.84, 0.65, 0.74, 0.67, 0.38, 0.7, 0.63, 0.74, 0.42, 0.56, 0.57], {"w": {"Ruy Lopez": 0.25, "Sicilian Defense": 0.15, "Nimzo-Indian Defense": 0.1, "King's Indian Defense": 0.1, "Caro-Kann Defense": 0.1, "Dutch Defense": 0.1}, "b": {"Sicilian Defense": 0.3, "Benoni Defense": 0.15, "Ruy Lopez": 0.1, "King's Indian Defense": 0.1, "English Opening": 0.1, "Torre Attack": 0.05}}], "Alexei Shirov": ["chaotic, sacrificial positions", [0.67, 0.66, 0.57, 0.55, 0.34, 0.6, 0.47, 0.8, 0.29, 0.72, 0.48], {"w": {"Sicilian Defense": 0.28, "Queen's Gambit Declined": 0.11, "King's Indian Defense": 0.11, "French Defense": 0.11, "Nimzo-Indian Defense": 0.11, "Zukertort Opening": 0.06}, "b": {"Sicilian Defense": 0.23, "King's Indian Defense": 0.18, "Ruy Lopez": 0.18, "Semi-Slav Defense": 0.09}}], "Alexander Alekhine": ["deep combinations and initiative", [0.54, 0.47, 0.56, 0.58, 0.63, 0.71, 0.46, 0.68, 0.47, 0.62, 0.56], {"w": {"Queen's Gambit Declined": 0.29, "Sicilian Defense": 0.11, "Queen's Gambit Accepted": 0.07, "Caro-Kann Defense": 0.07}, "b": {"French Defense": 0.17, "Queen's Pawn Game": 0.08, "Grünfeld Defense": 0.08, "Colle System": 0.08, "Caro-Kann Defense": 0.08, "Blumenfeld Countergambit Accepted": 0.08}}], "Veselin Topalov": ["exchange sacrifices and relentless pressure", [0.94, 0.47, 0.65, 0.54, 0.33, 0.5, 0.67, 0.6, 0.36, 0.44, 0.47], {"w": {"Sicilian Defense": 0.27, "Caro-Kann Defense": 0.18, "Ruy Lopez": 0.14, "English Opening": 0.09}, "b": {"Sicilian Defense": 0.33, "King's Indian Defense": 0.11, "Nimzo-Indian Defense": 0.11, "Bishop's Opening": 0.06, "Benoni Defense": 0.06, "English Opening": 0.06}}], "Richárd Rapport": ["creative, offbeat attacking chess", [0.5, 0.44, 0.63, 0.62, 0.5, 0.53, 0.47, 0.59, 0.18, 0.52, 0.41], {"w": {"Sicilian Defense": 0.26, "Trompowsky Attack": 0.16, "Italian Game": 0.11, "English Opening": 0.11, "King's Indian Attack": 0.11, "Vienna Game": 0.05}, "b": {"King's Indian Defense": 0.14, "Sicilian Defense": 0.14, "Modern Defense": 0.14, "Ruy Lopez": 0.1, "Slav Defense": 0.1}}], "Hikaru Nakamura": ["tactical, fighting chess", [0.7, 0.44, 0.49, 0.72, 0.4, 0.53, 0.36, 0.59, 0.4, 0.69, 0.43], {"w": {"Nimzo-Larsen Attack": 0.18, "Ruy Lopez": 0.18, "Hungarian Opening": 0.18, "Sicilian Defense": 0.12, "Zukertort Opening": 0.12, "King's Indian Attack": 0.12}, "b": {"Queen's Pawn Game": 0.17, "Modern Defense": 0.17, "Sicilian Defense": 0.17}}], "Judit Polgár": ["fearless attacking chess", [0.6, 0.5, 0.45, 0.31, 0.42, 0.74, 0.42, 0.85, 0.48, 0.46, 0.14], {"w": {"Sicilian Defense": 0.44, "Ruy Lopez": 0.31, "Caro-Kann Defense": 0.12, "French Defense": 0.06, "London System": 0.06}, "b": {"Sicilian Defense": 0.42, "King's Indian Defense": 0.21, "Zukertort Opening": 0.08}}], "Paul Morphy": ["fast development and direct attacks in open games", [0.69, 0.91, 0.83, 0.81, 0.46, 0.8, 0.79, 0.51, 0.36, 0.44, 0.49], {"w": {"Italian Game": 0.41, "Sicilian Defense": 0.14, "King's Gambit Accepted": 0.09, "King's Gambit Declined": 0.09, "Scandinavian Defense": 0.09}, "b": {"Italian Game": 0.17, "Petrov's Defense": 0.11, "Four Knights Game": 0.11, "Tarrasch Defense": 0.11, "Scotch Game": 0.06, "King's Gambit Accepted": 0.06}}], "Garry Kasparov": ["dynamic, aggressive play with deep opening prep", [0.65, 0.59, 0.65, 0.65, 0.37, 0.5, 0.42, 0.74, 0.57, 0.45, 0.4], {"w": {"Sicilian Defense": 0.29, "English Opening": 0.12, "Catalan Opening": 0.12, "Caro-Kann Defense": 0.12, "Slav Defense": 0.06, "Queen's Indian Defense": 0.06}, "b": {"Sicilian Defense": 0.22, "King's Indian Defense": 0.17, "Zukertort Opening": 0.13, "Semi-Slav Defense": 0.09, "Neo-Grünfeld Defense": 0.09}}], "Shakhriyar Mamedyarov": ["fast, aggressive, unbalanced play", [0.5, 0.67, 0.57, 0.67, 0.46, 0.53, 0.54, 0.55, 0.48, 0.53, 0.5], {"w": {"Queen's Gambit Declined": 0.38, "Slav Defense": 0.1, "Semi-Slav Defense": 0.1, "Queen's Indian Defense": 0.1}, "b": {"Ruy Lopez": 0.21, "Grünfeld Defense": 0.11, "Queen's Gambit Declined": 0.05, "Zukertort Opening": 0.05, "Italian Game": 0.05, "Sicilian Defense": 0.05}}], "Alireza Firouzja": ["speed and sharp, attacking positions", [0.66, 0.58, 0.5, 0.59, 0.33, 0.47, 0.48, 0.57, 0.24, 0.65, 0.5], {"w": {"Sicilian Defense": 0.21, "King's Indian Defense": 0.11, "Slav Defense": 0.05, "Italian Game": 0.05, "Nimzo-Indian Defense": 0.05, "Queen's Gambit Accepted": 0.05}, "b": {"Caro-Kann Defense": 0.29, "Ruy Lopez": 0.14, "Sicilian Defense": 0.14, "King's Indian Defense": 0.1}}], "Ian Nepomniachtchi": ["quick, intuitive, active play", [0.81, 0.51, 0.4, 0.58, 0.45, 0.36, 0.59, 0.64, 0.71, 0.48, 0.5], {"w": {"Sicilian Defense": 0.41, "Ruy Lopez": 0.24, "English Opening": 0.12, "King's Indian Attack": 0.06, "King's Indian Defense": 0.06, "Caro-Kann Defense": 0.06}, "b": {"Sicilian Defense": 0.3, "Petrov's Defense": 0.09, "French Defense": 0.09, "Neo-Grünfeld Defense": 0.09, "Zukertort Opening": 0.09, "Grünfeld Defense": 0.09}}], "Gukesh D": ["fighting spirit and long, tense games", [0.51, 0.62, 0.62, 0.65, 0.34, 0.59, 0.75, 0.57, 0.57, 0.61, 0.66], {"w": {"Queen's Gambit Accepted": 0.17, "Queen's Gambit Declined": 0.17, "Tarrasch Defense": 0.17, "Italian Game": 0.17, "Semi-Slav Defense": 0.17, "Sicilian Defense": 0.17}, "b": {"Queen's Gambit Declined": 0.25, "English Opening": 0.25, "Sicilian Defense": 0.25, "Italian Game": 0.25}}], "Bobby Fischer": ["clear, active 1.e4 chess and clean technique", [0.66, 0.59, 0.55, 0.73, 0.27, 0.37, 0.58, 0.57, 0.69, 0.57, 0.5], {"w": {"Sicilian Defense": 0.5, "Ruy Lopez": 0.25, "Petrov's Defense": 0.25}, "b": {"King's Indian Defense": 0.33, "Sicilian Defense": 0.33, "Queen's Gambit Declined": 0.17, "Hungarian Opening": 0.17}}], "Levon Aronian": ["imaginative, creative ideas", [0.43, 0.73, 0.52, 0.51, 0.59, 0.43, 0.5, 0.62, 0.69, 0.41, 0.47], {"w": {"Slav Defense": 0.2, "Sicilian Defense": 0.2, "Queen's Gambit Declined": 0.2, "English Opening": 0.2, "Neo-Grünfeld Defense": 0.2}, "b": {"Nimzo-Indian Defense": 0.4, "Queen's Gambit Declined": 0.2, "Queen's Indian Defense": 0.2, "Ruy Lopez": 0.2}}], "Emanuel Lasker": ["practical, psychological fighting chess", [0.63, 0.45, 0.59, 0.55, 0.66, 0.5, 0.53, 0.39, 0.58, 0.7, 0.51], {"w": {"Ruy Lopez": 0.5, "King's Gambit Declined": 0.12, "Queen's Pawn Game": 0.12, "Queen's Gambit Declined": 0.12, "Danish Gambit Declined": 0.12}, "b": {"Queen's Pawn Game": 0.5, "Queen's Gambit Declined": 0.5}}], "Ding Liren": ["solid positional play with sudden tactics", [0.53, 0.39, 0.41, 0.52, 0.42, 0.53, 0.67, 0.43, 0.41, 0.57, 0.73], {"w": {"King's Indian Defense": 0.29, "Sicilian Defense": 0.29, "Ruy Lopez": 0.14, "Réti Opening": 0.14, "Queen's Gambit Accepted": 0.14}, "b": {"Four Knights Game": 0.33, "Caro-Kann Defense": 0.33, "English Opening": 0.33}}], "Magnus Carlsen": ["grinding small edges in long games and endgames", [0.46, 0.39, 0.46, 0.52, 0.56, 0.37, 0.53, 0.45, 0.61, 0.51, 0.68], {"w": {"French Defense": 0.4, "English Opening": 0.2, "Petrov's Defense": 0.2, "Nimzo-Larsen Attack": 0.2}, "b": {"Zukertort Opening": 0.2, "Trompowsky Attack": 0.2, "Queen's Gambit Declined": 0.2, "Sicilian Defense": 0.2, "Queen's Gambit Accepted": 0.2}}], "Vasily Smyslov": ["harmonious play and endgame technique", [0.28, 0.39, 0.36, 0.48, 0.64, 0.37, 0.79, 0.42, 0.73, 0.59, 0.74], {"w": {"English Opening": 0.38, "Ruy Lopez": 0.25, "Sicilian Defense": 0.12, "Caro-Kann Defense": 0.12, "Nimzo-Indian Defense": 0.12}, "b": {"Grünfeld Defense": 0.5, "Neo-Grünfeld Defense": 0.5}}], "Wesley So": ["solid, low-risk technical chess", [0.25, 0.39, 0.26, 0.37, 0.54, 0.16, 0.7, 0.37, 0.45, 0.33, 0.58], {"w": {"Italian Game": 0.5, "King's Indian Defense": 0.25, "French Defense": 0.25}, "b": {"Nimzo-Indian Defense": 0.33, "Ruy Lopez": 0.17, "Slav Defense": 0.17, "Pirc Defense": 0.17, "King's Indian Defense": 0.17}}], "Vladimir Kramnik": ["solid structures and early simplification", [0.22, 0.32, 0.26, 0.42, 0.78, 0.37, 0.58, 0.37, 0.59, 0.42, 0.65], {"w": {"Benoni Defense": 0.2, "Italian Game": 0.2, "Slav Defense": 0.2, "Grünfeld Defense": 0.2, "Queen's Gambit Accepted": 0.2}, "b": {"Petrov's Defense": 0.2, "Sicilian Defense": 0.2, "Slav Defense": 0.2, "Semi-Slav Defense": 0.2, "Queen's Indian Defense": 0.2}}], "Anatoly Karpov": ["slow positional squeezes", [0.19, 0.46, 0.38, 0.5, 0.47, 0.23, 0.78, 0.38, 0.59, 0.37, 0.85], {"w": {"Ruy Lopez": 0.22, "Petrov's Defense": 0.22, "Queen's Indian Defense": 0.11, "Neo-Grünfeld Defense": 0.11, "Sicilian Defense": 0.11, "Caro-Kann Defense": 0.11}, "b": {"Caro-Kann Defense": 1}}], "Viktor Korchnoi": ["stubborn, counterattacking defense", [0.55, 0.45, 0.49, 0.54, 0.42, 0.36, 0.39, 0.59, 0.57, 0.82, 0.5], {"w": {"King's Indian Defense": 0.17, "Philidor Defense": 0.17, "Queen's Gambit Declined": 0.17, "Dutch Defense": 0.17, "Neo-Grünfeld Defense": 0.17, "English Opening": 0.17}, "b": {"French Defense": 0.5, "Zukertort Opening": 0.25, "Grünfeld Defense": 0.25}}], "Boris Spassky": ["universal play with attacking flair", [0.54, 0.52, 0.62, 0.7, 0.42, 0.64, 0.64, 0.47, 0.5, 0.57, 0.47], {"w": {"Sicilian Defense": 0.29, "Nimzo-Indian Defense": 0.29, "Benoni Defense": 0.14, "Ruy Lopez": 0.14, "King's Gambit Declined": 0.14}, "b": {"French Defense": 0.33, "Tarrasch Defense": 0.33, "Torre Attack": 0.33}}], "Viswanathan Anand": ["quick, natural, active play", [0.63, 0.59, 0.43, 0.58, 0.42, 0.43, 0.75, 0.57, 0.41, 0.59, 0.55], {"w": {"Ruy Lopez": 0.25, "Sicilian Defense": 0.25, "Pirc Defense": 0.12, "Trompowsky Attack": 0.12, "Petrov's Defense": 0.12, "Zukertort Opening": 0.12}, "b": {"King's Indian Defense": 0.5, "Queen's Pawn Game": 0.5}}], "Vasyl Ivanchuk": ["unpredictable, creative play", [0.56, 0.73, 0.59, 0.55, 0.42, 0.57, 0.54, 0.39, 0.46, 0.57, 0.42], {"w": {"Queen's Indian Defense": 0.25, "Queen's Gambit Accepted": 0.25, "Grünfeld Defense": 0.25, "Ruy Lopez": 0.25}, "b": {"French Defense": 0.33, "Semi-Slav Defense": 0.17, "Ruy Lopez": 0.17, "King's Indian Defense": 0.17, "Catalan Opening": 0.17}}], "Fabiano Caruana": ["deep preparation and precise calculation", [0.49, 0.52, 0.33, 0.62, 0.34, 0.37, 0.86, 0.34, 0.61, 0.46, 0.64], {"w": {"Nimzo-Indian Defense": 0.33, "Sicilian Defense": 0.33, "Modern Defense": 0.33}, "b": {"Sicilian Defense": 0.29, "Catalan Opening": 0.14, "Queen's Gambit Declined": 0.14, "Nimzo-Larsen Attack": 0.14, "English Opening": 0.14, "Italian Game": 0.14}}], "Mikhail Botvinnik": ["scientific, planned play", [0.33, 0.39, 0.35, 0.66, 0.4, 0.37, 0.53, 0.55, 0.49, 0.5, 0.65], {"w": {"Nimzo-Indian Defense": 0.4, "Four Knights Game": 0.2, "Catalan Opening": 0.2, "Grünfeld Defense": 0.2}, "b": {"Four Knights Game": 0.2, "Sicilian Defense": 0.2, "Ruy Lopez": 0.2, "Grünfeld Defense": 0.2, "Zukertort Opening": 0.2}}], "Wilhelm Steinitz": ["positional principles, the bishop pair and stubborn defense", [0.48, 0.39, 0.32, 0.58, 0.42, 0.36, 0.3, 0.54, 0.78, 0.58, 0.54], {"w": {"Sicilian Defense": 0.5, "Queen's Gambit Declined": 0.25, "Vienna Game": 0.25}, "b": {"Ruy Lopez": 0.5, "Scotch Game": 0.17, "Italian Game": 0.17, "King's Gambit Accepted": 0.17}}], "Akiba Rubinstein": ["pure positional play and rook endgames", [0.35, 0.49, 0.2, 0.5, 0.64, 0.23, 0.63, 0.37, 0.65, 0.53, 0.81], {"w": {"London System": 0.17, "Old Indian Defense": 0.17, "Benoni Defense": 0.17, "Tarrasch Defense": 0.17, "Rubinstein Opening": 0.17, "Bishop's Opening": 0.17}, "b": {"Four Knights Game": 0.5, "Ruy Lopez": 0.25, "Queen's Gambit Declined": 0.25}}], "Anish Giri": ["very solid, hard-to-beat play", [0.29, 0.39, 0.33, 0.4, 0.79, 0.23, 0.7, 0.37, 0.65, 0.5, 0.75], {"w": {"Ruy Lopez": 0.29, "Slav Defense": 0.29, "Queen's Gambit Declined": 0.14, "Caro-Kann Defense": 0.14, "Italian Game": 0.14}, "b": {"Modern Defense": 0.33, "Sicilian Defense": 0.33, "Ruy Lopez": 0.33}}], "José Raúl Capablanca": ["simple, clean play and endgame mastery", [0.21, 0.45, 0.41, 0.59, 0.69, 0.16, 0.74, 0.26, 0.54, 0.43, 0.63], {"w": {"Queen's Gambit Declined": 0.4, "French Defense": 0.2, "Slav Defense": 0.2, "Ruy Lopez": 0.2}, "b": {"Four Knights Game": 0.2, "Queen's Gambit Declined": 0.2, "East Indian Defense": 0.2, "Italian Game": 0.2, "Pseudo Queen's Indian Defense": 0.2}}], "Tigran Petrosian": ["prophylaxis, closed positions and strong knights", [0.3, 0.19, 0.49, 0.43, 0.49, 0.23, 0.46, 0.25, 0.43, 0.3, 0.73], {"w": {"Tarrasch Defense": 0.33, "Queen's Indian Defense": 0.33, "Modern Defense": 0.33}, "b": {"Sicilian Defense": 0.43, "French Defense": 0.14, "Caro-Kann Defense": 0.14, "Benoni Defense": 0.14, "Nimzo-Indian Defense": 0.14}}]};
STYLE_SPREAD = 0.617;
let _ecoMap = null, _ecoBook = null;
// every position along a named opening line (the bundled Lichess list) — counts as Book in Game Review (Dec 22),
// with or without a Lichess token. A bad move in a trap line still isn't Book: classifyGame only keeps Book for small losses.
function ecoBook() { if (!_ecoBook) { _ecoMap = null; ecoMap(); } return _ecoBook; }
function isEcoBook(fen) { try { return ecoBook().has(fenKey(fen)); } catch (e) { return false; } }
// systems players think of as their own opening, even though the list files them under a bigger family
const ECO_SYSTEMS = ['London System', 'Jobava London System', 'Colle System', 'Stonewall Attack', 'Torre Attack', 'Trompowsky Attack'];
function ecoMap() {
  if (_ecoMap && _ecoBook) return _ecoMap; _ecoMap = new Map(); _ecoBook = new Set();
  // a move tree of all lines, walked once with undo, so shared beginnings are only played once
  const root = { k: {} };
  for (const e of ECO) { let n = root; for (const m of e[e.length - 1].split(' ')) n = n.k[m] ||= { k: {} }; n.e = e; }
  const c = new Chess(); let depth = 0; const path = [];
  const walk = n => {
    if (depth) _ecoBook.add(fenKey(c.fen()));
    if (n.e) { const k = fenKey(c.fen()); const prev = _ecoMap.get(k); if (!prev || depth < prev.n) {
      let f = ECO_F[n.e[0]], v = n.e.length === 3 ? n.e[1] : '';
      const sys = ECO_SYSTEMS.find(x => v === x || v.startsWith(x + ':') || v.startsWith(x + ' ') || v.startsWith('Accelerated ' + x)); if (sys) { const rest = v.replace(sys, '').replace(/^Accelerated\s*/, '').replace(/^[:,\s]+/, ''); v = /^Accelerated/.test(n.e[1]) ? 'Accelerated' + (rest ? ' ' + rest : '') : rest; f = sys; }
      _ecoMap.set(k, { f, v, n: depth, m: path.slice() }); if (!v) { const fl = _ecoMap.fam ||= {}; if (!fl[f] || fl[f].length > path.length) fl[f] = path.slice(); } } }
    for (const [m, ch] of Object.entries(n.k)) { let ok; try { ok = c.move(m); } catch (x) { ok = null; } if (!ok) continue; depth++; path.push(m); walk(ch); path.pop(); depth--; c.undo(); }
  };
  walk(root);
  return _ecoMap;
}
function ecoOf(g) {
  const P = fullGame(g); if (P.fens[0] !== START) return null; const M = ecoMap(); let best = null;
  for (let i = 1; i < Math.min(P.fens.length, 41); i++) { const e = M.get(fenKey(P.fens[i])); if (e) best = e; }
  return best ? { base: best.f, fam: best.v || '(main line)', m: best.m } : null;
}
// ---- tactic motifs: what kind of tactic a move is (fork, pin, back-rank mate…) ----
const TAC_V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const TAC_NAMES = { brm: 'Back-rank mate', mate: 'Checkmate', dbl: 'Double check', fork: 'Fork', disc: 'Discovered attack', pin: 'Pin', skewer: 'Skewer', hang: 'Hanging piece', promo: 'Promotion', mattack: 'Mating attack' };
function tacticMotif(fen, uci, mateAfter) {
  let c0, c, m; try { c0 = new Chess(fen); c = new Chess(fen); m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); } catch (e) { return null; } if (!m) return null;
  const me = m.color, them = me === 'w' ? 'b' : 'w', to = m.to, mv = TAC_V[m.piece];
  const sqs = []; for (const row of c.board()) for (const x of row) if (x) sqs.push(x);
  const kSq = sqs.find(x => x.type === 'k' && x.color === them)?.square;
  if (c.isCheckmate()) { const r = kSq[1]; const back = them === 'w' ? '1' : '8'; return r === back && m.piece !== 'p' && 'rq'.includes(m.piece) ? 'brm' : 'mate'; }
  if (c.inCheck() && kSq && c.attackers(kSq, me).length >= 2) return 'dbl';
  const enemy = sqs.filter(x => x.color === them && x.type !== 'p');
  const hits = sq => c.attackers(sq, me).includes(to);
  const loose = x => x.type === 'k' || TAC_V[x.type] > mv || c.attackers(x.square, them).length === 0;
  const forked = enemy.filter(x => hits(x.square) && loose(x));
  if (forked.length >= 2) return 'fork';
  // discovered: another of my pieces now attacks a valuable enemy piece (or gives check) that it didn't before
  for (const x of enemy) { if (x.type !== 'k' && TAC_V[x.type] < 5) continue; const now = c.attackers(x.square, me).filter(a => a !== to), before = c0.attackers(x.square, me); if (now.some(a => !before.includes(a))) return 'disc'; }
  // pins & skewers along the moved slider's lines
  if ('brq'.includes(m.piece)) {
    const dirs = m.piece === 'b' ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : m.piece === 'r' ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
    const at = (f, r) => (f < 0 || f > 7 || r < 0 || r > 7) ? undefined : c.get('abcdefgh'[f] + (r + 1));
    const f0 = to.charCodeAt(0) - 97, r0 = +to[1] - 1;
    for (const [df, dr] of dirs) {
      let f = f0 + df, r = r0 + dr, first = null, p;
      while ((p = at(f, r)) !== undefined) { if (p) { if (!first) { if (p.color !== them) break; first = p; } else { if (p.color === them) { if (p.type === 'k' || TAC_V[p.type] > TAC_V[first.type]) return 'pin'; if ((first.type === 'k' || TAC_V[first.type] > TAC_V[p.type]) && TAC_V[p.type] >= 3) return 'skewer'; } break; } } f += df; r += dr; }
    }
  }
  if (m.captured && TAC_V[m.captured] >= 3 && (c0.attackers(to, them).length === 0 || TAC_V[m.captured] > mv)) return 'hang';
  if (m.promotion) return 'promo';
  if (mateAfter) return 'mattack';
  return null;
}
// per-game results that need chess.js (tactic motifs, piece trades, tension) are cached — each game is only worked out once
const _gx = new Map();
function gmemo(g, st, k, fn) { const key = (g._src || g.id) + '|' + st.h + '|' + (st.v || 0) + '|' + (/^ten/.test(k) ? '' : g.my) + '|' + k; /* Dec 24: the opponents' view (_src) shares the side-independent work */ if (_gx.has(key)) return _gx.get(key); const v = fn(); _gx.set(key, v); return v; }
function insightStats(games) {
  const have = { w: new Set(), b: new Set() };
  for (const f of awake(Store.data.files)) for (const n of Object.values(f.tree.nodes)) have[f.color]?.add(fenKey(n.fen));
  const side = () => ({ acc: [], ph: { open: [], mid: [], end: [] }, inPrep: [], afterPrep: [], cls: Object.fromEntries(CLS_KEYS.map(k => [k, 0])), moves: 0,
    errPh: { open: [0, 0], mid: [0, 0], end: [0, 0] }, piece: {}, pieceAcc: {}, missedMate: 0, mateChances: 0, conv: [0, 0], comeback: [0, 0], defend: [0, 0], capChk: [0, 0], om: [0, 0], firstErr: [],
    time: { ph: { open: [0, 0], mid: [0, 0], end: [0, 0] }, low: [0, 0, 0], norm: [0, 0, 0], games: 0 }, timeLoss: 0, losses: 0, games: 0, gameAcc: [] });
  const me = side(), pe = side();
  const meta = { bril: [], reviewed: 0, total: games.length, swing: [], struct: { open: [], semi: [], closed: [] }, queens: { off: [], on: [] }, blunderGames: [], cleanGames: [], byColor: { w: [], b: [] }, byTc: {}, byRes: { W: [], D: [], L: [] }, trend: [], clockGames: 0,
    lead: { 10: [], 20: [] }, leadScore: { ahead: [], behind: [], even: [] }, scramble: [], gaById: {}, saves: [], sharp: { flips: [], oppCastle: [], mate: [], decisive: [], len: [] }, e4: [0, 0], reachEnd: [], tac: {}, style: { gambit: [], castle: [], storm: [], bxn: [], exch: [], counter: [0, 0], tension: [0, 0], psac: [] } };
  const harmMean = a => a.length ? accStretch(a.reduce((x, y) => x + y, 0) / a.length) : null; // accuracy of a set of moves (name kept): average, spread like Chess.com
  const ptOf = g => g.res === 'W' ? 1 : g.res === 'D' ? .5 : 0;
  const sorted = [...games].sort((a, b) => a.end - b.end);
  for (const g of sorted) {
    const st = gstat(g); if (!st) continue; meta.reviewed++;
    const P = fullGame(g); const n = Math.min(st.m.length, P.sans.length); if (n < 4) continue;
    const pt = ptOf(g); const sMe = g.my === 'w' ? 1 : -1;
    const ev = i => i === 0 ? st.e0 : st.m[i - 1][2]; // eval (white's view) after ply i
    const wpMe = i => winPct(sMe * ev(i));
    let exit = n + 1; for (let i = 1; i <= n; i++) if (!have[g.my].has(fenKey(P.fens[i]))) { exit = i; break; }
    const accs = { me: [], pe: [] }; const firstErr = { me: null, pe: null };
    let maxW = 0, minW = 100, minAt = 0, myErr = false, state = 0, flips = 0; const myW = [];
    const base = +(g.tcs || '').split('+')[0] || 0, inc = +(g.tcs || '').split('+')[1] || 0;
    const clk = g.clk && base && !/\//.test(g.tcs || '') ? g.clk : null; if (clk) { meta.clockGames++; me.time.games++; pe.time.games++; }
    const lastClk = { w: base * 10, b: base * 10 }; let scr = false;
    for (let i = 1; i <= n; i++) {
      const cls = CLS_KEYS[st.m[i - 1][0]] || 'good', acc = st.m[i - 1][1];
      const fenB = P.fens[i - 1]; const mover = stm(fenB); const mine = mover === g.my; const S = mine ? me : pe;
      const phase = isEndgame(fenB) ? 'end' : i <= 20 ? 'open' : 'mid';
      if (acc != null) { S.acc.push(acc); S.ph[phase].push(acc); (mine ? accs.me : accs.pe).push(acc); } S.cls[cls]++; S.moves++;
      if (mine && cls === 'brilliant') meta.bril.push({ g, ply: i, fen: fenB, uci: P.ucis[i - 1], san: P.sans[i - 1], col: g.my });
      const err = cls === 'mistake' || cls === 'blunder';
      S.errPh[phase][0] += cls === 'blunder' ? 1 : 0; S.errPh[phase][1]++;
      const san = P.sans[i - 1]; const pc = /^O-O/.test(san) ? 'K' : /^[KQRBN]/.test(san) ? san[0] : 'P';
      if (acc != null) (S.pieceAcc[pc] ||= []).push(acc);
      if (err) S.piece[pc] = (S.piece[pc] || 0) + 1;
      if ((err || cls === 'miss') && firstErr[mine ? 'me' : 'pe'] == null) firstErr[mine ? 'me' : 'pe'] = Math.ceil(i / 2);
      if (mine) { if (acc != null) { if (i < exit) me.inPrep.push(acc); else if (i < exit + 20) me.afterPrep.push(acc); } if (cls === 'blunder') myErr = true; }
      S.capChk[0] += /[x+#]/.test(san) ? 1 : 0; S.capChk[1]++;
      if (st.mt?.includes(i)) { S.mateChances++; const after = ev(i) * (mover === 'w' ? 1 : -1); if (after < 9000) S.missedMate++; }
      const w = wpMe(i); if (mine) myW.push([w, i]); meta.swing.push(Math.abs(w - wpMe(i - 1)));
      const ns = w >= 65 ? 1 : w <= 35 ? -1 : 0; if (ns && state && ns !== state) flips++; if (ns) state = ns;
      if (clk && clk[i - 1] != null) {
        const before = lastClk[mover]; const spent = Math.max(0, before - clk[i - 1] + inc * 10); lastClk[mover] = clk[i - 1];
        const T = S.time; T.ph[phase][0] += spent; T.ph[phase][1]++;
        const low = before < Math.max(50, base * 10 * 0.1); const bucket = low ? T.low : T.norm; bucket[0]++; bucket[1] += err ? 1 : 0;
        // time scramble: the first moment both clocks are under 1 minute while the position is roughly equal
        if (!scr && base > 60 && lastClk.w < 600 && lastClk.b < 600) { scr = true; if (w >= 35 && w <= 65) meta.scramble.push(pt); }
      }
    }
    // tactics: found (you punished a mistake or played Great/Brilliant), missed (you had one and didn't play it), fell for (your opponent's)
    for (const [mo, kind] of gmemo(g, st, 'tac', () => { const L = [];
    for (let i = 1; i <= n; i++) {
      const a = st.m[i - 1], cls = CLS_KEYS[a[0]], mine = stm(P.fens[i - 1]) === g.my; const prev = i > 1 ? CLS_KEYS[st.m[i - 2][0]] : null; const prevErr = ['mistake', 'blunder', 'miss'].includes(prev);
      const mateAfter = Math.abs(a[2]) >= 9000 && (a[2] > 0) === (stm(P.fens[i - 1]) === 'w');
      const good = cls === 'brilliant' || cls === 'great' || (prevErr && ['best', 'excellent'].includes(cls));
      let kind = null, uci = null;
      if (mine && good) { kind = 0; uci = P.ucis[i - 1]; }
      else if (mine && a[3] && (cls === 'miss' || (prevErr && ['mistake', 'blunder'].includes(cls)))) { kind = 1; uci = a[3]; }
      else if (!mine && good) { kind = 2; uci = P.ucis[i - 1]; }
      else if (!mine && a[3] && (cls === 'miss' || (prevErr && ['mistake', 'blunder'].includes(cls)))) { kind = 3; uci = a[3]; }
      if (kind == null) continue;
      const mo = tacticMotif(P.fens[i - 1], uci, kind === 1 || kind === 3 ? false : mateAfter); if (mo) L.push([mo, kind]);
    } return L; })) (meta.tac[mo] ||= [0, 0, 0, 0])[kind]++;
    // worse / winning must last: the win chance after 2 of your moves in a row (a one-move engine blip doesn't count)
    for (let k = 0; k + 1 < myW.length; k++) { const hi = Math.max(myW[k][0], myW[k + 1][0]), lo = Math.min(myW[k][0], myW[k + 1][0]); if (hi < minW) { minW = hi; minAt = myW[k][1]; } if (lo > maxW) maxW = lo; }
    if (myW.length < 2) { minW = 50; maxW = 50; }
    // only-move moments (one move keeps you in the game, the others lose a lot)
    for (const [ply, found] of st.om || []) { const S = stm(P.fens[ply - 1]) === g.my ? me : pe; S.om[1]++; S.om[0] += found ? 1 : 0; }
    me.firstErr.push(firstErr.me); pe.firstErr.push(firstErr.pe);
    if (clk) for (const mv of [10, 20]) { const iw = mv * 2 - 2, ib = mv * 2 - 1; if (clk[ib] == null) continue; const d = (g.my === 'w' ? clk[iw] - clk[ib] : clk[ib] - clk[iw]) / 10; meta.lead[mv].push(d); if (mv === 20) meta.leadScore[d > 10 ? 'ahead' : d < -10 ? 'behind' : 'even'].push(pt); }
    const ga = harmMean(accs.me), gp = harmMean(accs.pe); meta.gaById[g.id] = { me: ga, pe: gp };
    if (ga != null) { me.gameAcc.push(ga); meta.byColor[g.my].push(ga); (meta.byTc[g.tc || 'other'] ||= []).push(ga); meta.byRes[g.res]?.push(ga); meta.trend.push({ me: ga, pe: gp, end: g.end }); }
    if (gp != null) pe.gameAcc.push(gp);
    me.games++; pe.games++;
    if (maxW >= 85) { me.conv[0]++; me.conv[1] += pt === 1 ? 1 : 0; pe.comeback[0]++; pe.comeback[1] += 1 - pt; }
    if (minW <= 15) { pe.conv[0]++; pe.conv[1] += pt === 0 ? 1 : 0; me.comeback[0]++; me.comeback[1] += pt; if (pt >= .5) meta.saves.push({ g, low: minW, at: minAt, pt }); }
    // worse but not lost (your win chance went to 35% or below, but never under 15%): did you still draw or win?
    if (minW <= 35 && minW > 15) { me.defend[0]++; me.defend[1] += pt >= .5 ? 1 : 0; }
    if (maxW >= 65 && maxW < 85) { pe.defend[0]++; pe.defend[1] += pt <= .5 ? 1 : 0; }
    (myErr ? meta.blunderGames : meta.cleanGames).push(pt);
    const f30 = P.fens[Math.min(30, P.fens.length - 1)].split(' ')[0]; const pawns = (f30.match(/p/gi) || []).length;
    meta.struct[pawns <= 10 ? 'open' : pawns >= 14 ? 'closed' : 'semi'].push({ pt, acc: ga });
    if (P.fens.length > 41) { const f40 = P.fens[40].split(' ')[0]; meta.queens[/q/.test(f40) || /Q/.test(f40) ? 'on' : 'off'].push(pt); }
    const cw = P.sans.findIndex((s, i) => i % 2 === 0 && /^O-O/.test(s)), cb = P.sans.findIndex((s, i) => i % 2 === 1 && /^O-O/.test(s));
    meta.sharp.flips.push(flips); meta.sharp.oppCastle.push(cw >= 0 && cb >= 0 && (P.sans[cw] === 'O-O-O') !== (P.sans[cb] === 'O-O-O') ? 1 : 0);
    meta.sharp.mate.push(/#$/.test(P.sans[P.sans.length - 1] || '') ? 1 : 0); meta.sharp.decisive.push(pt === .5 ? 0 : 1); meta.sharp.len.push(Math.ceil(P.sans.length / 2));
    meta.reachEnd.push(P.fens.some(isEndgame) ? 1 : 0);
    { // style traits of YOUR play in this game
      const V = { p: 1, n: 3, b: 3, r: 5, q: 9 }; const mat = fen => { let w = 0, b = 0; for (const ch of fen.split(' ')[0]) { const v = V[ch.toLowerCase()]; if (v) ch === ch.toLowerCase() ? b += v : w += v; } return g.my === 'w' ? w - b : b - w; };
      // gambit: down material by choice in the first 12 moves (still ≥ 40% win chance, for two plies in a row)
      let gb = 0; for (let i = 1; i < Math.min(24, n); i++) if (mat(P.fens[i]) <= -1 && mat(P.fens[i + 1]) <= -1 && wpMe(i) >= 40 && wpMe(i + 1) >= 40) { gb = 1; break; }
      meta.style.gambit.push(gb);
      const myIdx = i => (g.my === 'w') === (i % 2 === 0); // sans index i is mine?
      const ci = P.sans.findIndex((x, i) => myIdx(i) && /^O-O/.test(x)); meta.style.castle.push(ci >= 0 && ci < 20 ? 1 : ci >= 0 ? .5 : 0);
      // pawn storm: 2+ of your pawn pushes toward the castled enemy king (its wing, past your 4th rank) before move 30
      const oc = P.sans.findIndex((x, i) => !myIdx(i) && /^O-O/.test(x)); let sto = 0;
      if (oc >= 0) { const wing = P.sans[oc].startsWith('O-O-O') ? 'abc' : 'fgh'; let k = 0; for (let i = 0; i < Math.min(60, P.ucis.length); i++) { if (!myIdx(i) || i < oc) continue; const u = P.ucis[i], fr = P.fens[i].split(' ')[0]; if (!/^[a-h]/.test(P.sans[i]) || /x/.test(P.sans[i])) continue; const r = +u[3]; if (wing.includes(u[2]) && (g.my === 'w' ? r >= 4 : r <= 5)) k++; } sto = k >= 2 ? 1 : 0; }
      meta.style.storm.push(sto);
      // bishop takes knight (giving up the bishop pair)
      const bx = gmemo(g, st, 'bxn', () => { let bx = 0; for (let i = 0; i < P.sans.length; i++) { if (!myIdx(i) || !/^Bx/.test(P.sans[i])) continue; const sq = P.ucis[i].slice(2, 4); try { const c = new Chess(P.fens[i]); const pc = c.get(sq); if (pc?.type === 'n') bx++; } catch (e) {} } return bx; });
      meta.style.bxn.push(bx);
      // exchange sacrifice: your rook takes a knight/bishop and is taken back on that square, while you're not losing
      const ex = gmemo(g, st, 'exch', () => { let ex = 0; for (let i = 0; i + 1 < Math.min(P.sans.length, n); i++) { if (!myIdx(i) || !/^Rx/.test(P.sans[i])) continue; const sq = P.ucis[i].slice(2, 4); let cap; try { cap = new Chess(P.fens[i]).get(sq); } catch (e) {} if (!cap || !'nb'.includes(cap.type)) continue; if (P.ucis[i + 1]?.slice(2, 4) === sq && /x/.test(P.sans[i + 1]) && wpMe(i + 1) >= 35) { ex = 1; break; } } return ex; });
      meta.style.exch.push(ex);
      // counterattack: when you're worse (win chance ≤ 35%), how many of your moves are checks or captures
      // tension: when one of your pawns could take an enemy pawn (first 20 moves), how often you take right away
      // piece sacrifice in attack: your Brilliant moves with a knight/bishop/rook/queen that land next to the enemy king or give check
      let ps = 0;
      for (let i = 1; i <= n; i++) {
        if (stm(P.fens[i - 1]) !== g.my) continue; const san = P.sans[i - 1];
        if (wpMe(i - 1) <= 35) { meta.style.counter[1]++; if (/[x+#]/.test(san)) meta.style.counter[0]++; }
        if (i <= 40) { const tn = gmemo(g, st, 'ten' + i, () => { try { const c = new Chess(P.fens[i - 1]); const pxp = c.moves({ verbose: true }).filter(m => m.piece === 'p' && m.captured === 'p'); return pxp.length ? (/^[a-h]x/.test(san) && pxp.some(m => m.san === san) ? 2 : 1) : 0; } catch (e) { return 0; } }); if (tn) { meta.style.tension[1]++; if (tn === 2) meta.style.tension[0]++; } }
        if (CLS_KEYS[st.m[i - 1][0]] === 'brilliant' && /^[NBRQ]/.test(san)) {
          const to = P.ucis[i - 1].slice(2, 4); let near = /[+#]/.test(san);
          if (!near) { const b = P.fens[i - 1].split(' ')[0].split('/'); const K = g.my === 'w' ? 'k' : 'K'; b.forEach((row, r) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { if (ch === K) { const kr = 8 - r, kf = f; if (Math.max(Math.abs(kf - (to.charCodeAt(0) - 97)), Math.abs(kr - +to[1])) <= 2) near = true; } f++; } } }); }
          if (near) ps++;
        }
      }
      meta.style.psac.push(ps);
    }
    if (g.my === 'w' && P.fens[0] === START) { meta.e4[1]++; if (P.sans[0] === 'e4') meta.e4[0]++; }
  }
  for (const g of games) { if (g.res === 'L') { me.losses++; if (g.term === 'lost-time') me.timeLoss++; } if (g.res === 'W') { pe.losses++; if (g.term === 'won-time') pe.timeLoss++; } }
  const tilt = { afterLoss: [], afterWin: [] }; for (let i = 1; i < sorted.length; i++) { const p = sorted[i - 1], g = sorted[i]; if (g.end - p.end > 3 * 3600e3) continue; if (p.res === 'L') tilt.afterLoss.push(ptOf(g)); if (p.res === 'W') tilt.afterWin.push(ptOf(g)); }
  const len = { short: [], mid: [], long: [] }; for (const g of games) { const k = fullGame(g).sans.length; len[k < 60 ? 'short' : k <= 100 ? 'mid' : 'long'].push(ptOf(g)); }
  const rating = { higher: [], equal: [], lower: [] }; for (const g of games) { const mr = +(g.my === 'w' ? g.wr : g.br), or = +(g.my === 'w' ? g.br : g.wr); if (!mr || !or) continue; rating[or - mr > 50 ? 'higher' : mr - or > 50 ? 'lower' : 'equal'].push(ptOf(g)); }
  // when you play: time of day, weekday, and where in a session (games less than 45 min apart = one session)
  const bucket = () => ({ pts: [], acc: [] }); const when = { tod: { morning: bucket(), afternoon: bucket(), evening: bucket(), night: bucket() }, dow: [0, 1, 2, 3, 4, 5, 6].map(bucket), sess: { a: bucket(), b: bucket(), c: bucket() } };
  let si = 0; sorted.forEach((g, i) => {
    if (!g.end) return; const d = new Date(g.end), h = d.getHours(); const a = meta.gaById[g.id]?.me;
    const put = B => { B.pts.push(ptOf(g)); if (a != null) B.acc.push(a); };
    put(when.tod[h >= 6 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 22 ? 'evening' : 'night']); put(when.dow[d.getDay()]);
    si = i && g.end - sorted[i - 1].end < 45 * 60e3 ? si + 1 : 1; put(when.sess[si <= 3 ? 'a' : si <= 5 ? 'b' : 'c']);
  });
  // openings: umbrella (e.g. Sicilian Defense) → variations
  const ops = { w: {}, b: {} }; for (const g of games) { const og = ecoOf(g); if (!og) continue; const U = ops[g.my][og.base] ||= { n: 0, pts: 0, acc: [], pacc: [], v: {}, m: ecoMap().fam?.[og.base] || og.m }; const V = U.v[og.fam] ||= { n: 0, pts: 0, acc: [], pacc: [], m: og.m }; if (og.m.length < V.m.length) V.m = og.m; if (!ecoMap().fam?.[og.base] && og.m.length < U.m.length) U.m = og.m; const a = meta.gaById[g.id];
    for (const X of [U, V]) { X.n++; X.pts += ptOf(g); if (a?.me != null) X.acc.push(a.me); if (a?.pe != null) X.pacc.push(a.pe); } }
  return { me, pe, meta, tilt, len, rating, when, ops, harmMean };
}
// win/loss score colours: under 47% red, 47–53% yellow, above 53% green
const scoreCls = v => v == null || isNaN(v) ? '' : v < 47 ? 'ins-bad' : v <= 53 ? 'ins-mid' : 'ins-good';
const Insights = {
  running: false, depth: 12,
  init() {
    const card = (id, t, extra = '') => `<div class="card ins-card" id="${id}"><h3 class="ins-h">${t}<span class="sp"></span>${extra}</h3><div class="ins-b"></div></div>`;
    const TABS = [['ov', '📊 Overview'], ['acc', '🎯 Accuracy'], ['tac', '✨ Brilliants'], ['op', '📖 Openings'], ['style', '⚔ Style'], ['mind', '🧠 Mindset']];
    if (!TABS.some(t => t[0] === Store.S.insTab)) Store.S.insTab = 'ov';
    if (!Store.S.insTc) Store.S.insTc = Store.S.myTc || 'all';
    $('#v-ins').innerHTML = `<div class="side ins-side" style="max-width:1150px;flex:1 1 100%">
      <div class="card" id="ins-top"><h3>🔬 Insights <span class="sp"></span><span class="small muted" style="text-transform:none;letter-spacing:0">rated games only</span></h3>
        <div class="row small" id="ins-pick">
          <select id="ins-tc" class="small" title="Time control for Insights (separate from the sidebar)">${[['all', 'All time controls'], ['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Rapid'], ['daily', 'Daily'], ['classical', 'Classical']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
          <select id="ins-t" class="small">${[['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 3 months'], ['365', 'Last year'], ['all', 'All time'], ['custom', 'Custom…']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
          <span id="ins-cust" style="display:none"><input type="date" id="ins-from" class="small"> – <input type="date" id="ins-to" class="small"> <button class="small primary" id="ins-apply">Apply</button></span>
          <span id="ins-busy" class="muted" style="display:none"><span class="spin"></span> updating…</span>
        </div>
        <div class="row small" id="ins-q" style="margin-top:4px"></div></div>
      <div class="gm-tabs" id="ins-tabs">${TABS.map(([k, t]) => `<button data-it="${k}">${t}</button>`).join('')}</div>
      <div class="ins-pane" data-ip="ov"><div class="card"><div id="ins-wdl"></div><div id="ins-rating" style="margin-top:8px"></div><div id="ins-sum" style="margin-top:8px"></div><div id="ins-chg"></div></div></div>
      <div class="ins-pane split" data-ip="acc">${card('ins-acc', '🎯 Accuracy')}<div class="ins-col2">${card('ins-mq', '♟ Move quality')}${card('ins-tac', '🗡 Tactics')}</div></div>
      <div class="ins-pane" data-ip="tac">${card('ins-bril', '✨ Brilliants')}</div>
      <div class="ins-pane" data-ip="op">${card('ins-op', '📖 Openings', '<button class="small" id="ins-gdrill" title="Drill the positions where your games left your files">🎯 Drill where I left prep</button>')}</div>
      <div class="ins-pane split" data-ip="style">${card('ins-style', '⚔ Style')}${card('ins-like', '🎭 You play most like…')}</div>
      <div class="ins-pane split" data-ip="mind">${card('ins-time', '⏱ Time management')}${card('ins-mind', '🧠 Mental game')}${card('ins-when', '📅 When you play best')}</div>
    </div>`;
    $$('[data-it]').forEach(b => b.onclick = () => this.tab(b.dataset.it));
    this.tab(Store.S.insTab, true);
    const TC = $('#ins-tc'); TC.value = Store.S.insTc;
    TC.onchange = () => { Store.S.insTc = TC.value; apply(); };
    const T = $('#ins-t'), today = new Date().toISOString().slice(0, 10);
    T.value = Store.S.insT || '90'; $('#ins-from').value = Store.S.insFrom || new Date(Date.now() - 90 * DAY).toISOString().slice(0, 10); $('#ins-to').value = Store.S.insTo || today; $('#ins-from').max = $('#ins-to').max = today;
    $('#ins-cust').style.display = T.value === 'custom' ? '' : 'none';
    const apply = () => { $('#ins-busy').style.display = ''; Store.save(); setTimeout(() => { this.render(); $('#ins-busy').style.display = 'none'; if (!this.running && Store.S.insAuto !== false) this.run(); }, 30); };
    T.onchange = () => { $('#ins-cust').style.display = T.value === 'custom' ? '' : 'none'; if (T.value === 'custom') return; Store.S.insT = T.value; apply(); };
    $('#ins-apply').onclick = () => { Store.S.insT = 'custom'; Store.S.insFrom = $('#ins-from').value; Store.S.insTo = $('#ins-to').value; apply(); };
    $('#ins-gdrill').onclick = () => Drill.startGames();
  },
  visible() { return Cur === 'ins'; },
  tab(t, quiet) { Store.S.insTab = t; $$('[data-it]').forEach(b => b.classList.toggle('on', b.dataset.it === t)); $$('.ins-pane').forEach(p => p.style.display = p.dataset.ip === t ? '' : 'none'); if (!quiet) Store.save(); },
  // the background review runs on any page except where you need the engine at full speed
  bgOk() { return !['ana', 'play'].includes(Cur) && !(Cur === 'drill' && (Practice.running() || Drill.active)); },
  tick() { if (!this.running && Store.S.insAuto !== false && Store.data.games.length && this.bgOk() && this.pool().some(g => !this.done(g))) this.run(); },
  // reviewed — or left out after 2 failed tries (Dec 26: one unreviewable game used to keep the count at 47 of 48 forever)
  done(g) { return !!gstat(g) || (Store.data.revFail?.[g.id] || 0) >= 2; },
  // rated games (unknown = older fetches count until refetched) of the sidebar's time control
  base() { const tc = Store.S.insTc || 'all'; return Store.data.games.filter(g => g.rated !== false && !isBanned(g) && (tc === 'all' || !tc || g.tc === tc)); },
  // Insights' own time range: 7 / 30 / 90 / 365 days, all, or custom dates
  range() { const t = Store.S.insT || '90'; if (t === 'all') return [0, Infinity]; if (t === 'custom') { const a = Date.parse(Store.S.insFrom || ''), b = Date.parse(Store.S.insTo || ''); return [isNaN(a) ? 0 : a, isNaN(b) ? Infinity : b + DAY]; } return [Date.now() - (+t) * DAY, Infinity]; },
  games() { const [a, b] = this.range(); return this.base().filter(g => g.end >= a && g.end < b); },
  pool() { return [...this.games()].sort((a, b) => b.end - a.end); },
  // the period just before the picked one, same length (for the ▲/▼ arrows); none for "All time"
  prevGames() { const [a, b] = this.range(); if (!a) return []; const e = Math.min(b, Date.now()), len = e - a; return this.base().filter(g => g.end >= a - len && g.end < a).sort((x, y) => y.end - x.end); },
  onShow() { this.render(); if (Store.S.insAuto !== false) this.run(); },
  onHide() { }, // keeps reviewing in the background
  async run() {
    if (this.running) return; const todo = [...this.pool(), ...this.prevGames()].filter(g => !this.done(g)); if (!todo.length) { this.renderQ(); return; }
    this.running = true; engines(); this.renderQ(); let k = 0;
    for (const g of todo) {
      while (this.running && Date.now() - UIBusy.last < 2500 && !this.visible()) await sleep(400); // step aside while you're clicking around
      if (!this.running || !this.bgOk()) break;
      this.cur = g; this.renderQ();
      let st = null; try { st = await reviewForStats(g, this.depth, () => !this.running || !this.bgOk()); } catch (e) { console.warn(e); }
      if (st) { (Store.data.gstats ||= {})[g.id] = st; Store.saveSoon(); if (++k % 3 === 0 && this.visible()) this.render(); else this.renderQ(); }
      else if (this.running && this.bgOk()) { const F = (Store.data.revFail ||= {}); F[g.id] = (F[g.id] || 0) + 1; Store.saveSoon(); } // a real failure, not a pause
    }
    this.running = false; this.cur = null; Store.save(); Harvest.run(); if (this.visible()) this.render(); else this.renderQ();
  },
  renderQ() {
    const el = $('#ins-q'); if (!el) return;
    if (!Store.data.games.length) { el.innerHTML = '<span class="muted">Load your games in <b>My Games</b> first.</span>'; return; }
    const P = this.pool(); const done = P.filter(g => this.done(g)).length;
    el.innerHTML = `<span><b>${done}</b> of ${P.length} games reviewed</span>
      ${done < P.length ? (this.running ? `<span class="muted"><span class="spin"></span> reviewing${this.cur ? ' vs ' + esc(Games.oppName(this.cur)) : ''}… (keeps going on other pages; pauses on Analyze, Play and puzzles)</span><button class="small" id="ins-pause">⏸ Pause</button>` : `<button class="small primary" id="ins-go">▶ Review the rest</button>`) : '<span style="color:var(--good)">✓ all reviewed</span>'}
      ${done < P.length ? `<div class="prog" style="flex:1 1 100%;margin-top:4px"><div style="width:${Math.round(done / Math.max(1, P.length) * 100)}%"></div></div>` : ''}`;
    $('#ins-pause') && ($('#ins-pause').onclick = () => { this.running = false; Store.S.insAuto = false; Store.save(); setTimeout(() => this.renderQ(), 50); });
    $('#ins-go') && ($('#ins-go').onclick = () => { Store.S.insAuto = true; Store.save(); this.run(); });
  },
  // the first time a game is counted its numbers are worked out (motifs, openings…) — done a few games at a time
  // so the page never freezes; afterwards they come from the cache
  _warm: new Set(),
  needsPrep() { return [...this.pool(), ...this.prevGames()].filter(g => { const st = gstat(g); return st && !this._warm.has(g.id + '|' + st.h); }); },
  async prepare(onStep) {
    if (this._prepping) return this._prepping;
    this._prepping = (async () => {
      if (!_ecoMap) await new Promise(r => warmEco(r));
      const L = this.needsPrep(); let k = 0; let t0 = performance.now();
      // Dec 24: the opponents' side is warmed here too (sliced, in the background) — the style match used to do it all at once on screen
      for (const g of L) { const st = gstat(g); try { insightStats([g]); insightStats([flipGame(g)]); } catch (e) { } this._warm.add(g.id + '|' + st.h); k++;
        if (performance.now() - t0 > 40) { onStep?.(k, L.length); await sleep(0); t0 = performance.now(); } }
    })().finally(() => { this._prepping = null; });
    return this._prepping;
  },
  render(force) {
    if (!$('#ins-q')) return;
    if (this.needsPrep().length) {
      const el = $('#ins-busy'); if (el) { el.style.display = ''; el.innerHTML = '<span class="spin"></span> preparing your insights…'; }
      this.renderQ(); this.prepare((k, n) => { if (el) el.innerHTML = `<span class="spin"></span> preparing your insights… ${k} of ${n} games`; }).then(() => { if (el) { el.style.display = 'none'; el.innerHTML = '<span class="spin"></span> updating…'; } if (this.visible()) this.render(force); });
      return;
    }
    // nothing Insights depends on changed since the last draw → keep the page as it is (fast tab switching)
    const S = Store.S, key = [Store.data.games.length, Object.keys(Store.data.gstats || {}).length, S.insT, S.insFrom, S.insTo, S.insTc, Object.keys(Store.data.oppSt || {}).length, Store.data.files.length, Store.data.files.reduce((a, f) => a + Object.keys(f.tree.nodes).length, 0)].join('|');
    if (!force && key === this._key && $('#ins-acc .ins-b')?.innerHTML) { this.renderQ(); return; }
    this._key = key;
    this.renderQ();
    const games = this.pool(); const all = this.games();
    const R = insightStats(games); this.R = R;
    // ▲/▼: every row compared with the period just before (same length), when both have 5+ reviewed games
    const Rp = insightStats(this.prevGames()); const cmpOk = R.meta.reviewed >= 5 && Rp.meta.reviewed >= 5;
    this._prev = null; this._rec = {}; this.paint(Rp, true);           // pass 1: record last period's numbers (nothing shown)
    this._prev = cmpOk ? this._rec : null; this._chg = []; this.paint(R, false); // pass 2: draw this period with arrows
    this.renderChanges(cmpOk); this.renderWDL(all, this.prevGames()); this.renderRating(all); this.renderBril(R);
    if (!this._tw) { this._tw = true; $('#v-ins').addEventListener('click', e => { const b = e.target.closest('[data-train]'); if (b) { e.stopPropagation(); this.train(b.dataset.train); } }); }
  },
  paint(R, recording) {
    const { me, pe, meta, harmMean } = R; let curSec = '';
    const sink = { set innerHTML(v) {} };
    const CARD = { 'ins-acc': 'Accuracy', 'ins-mq': 'Move quality', 'ins-style': 'Style', 'ins-time': 'Time', 'ins-mind': 'Mental game' }; let curCard = '';
    const B = id => { curCard = CARD[id] || ''; curSec = ''; return recording ? sink : $('#' + id + ' .ins-b'); };
    const avg = a => a?.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const pct = v => v == null || isNaN(v) ? '—' : Math.round(v) + '%';
    const score = a => a?.length ? avg(a) * 100 : null;
    const rate = (a, b) => b ? a / b * 100 : null;
    const n1 = v => v == null || isNaN(v) ? '—' : v.toFixed(1);
    const arr = () => ''; // (old per-row month arrows — replaced by the automatic comparison in row())
    // row: label, you, peers, formatter, higher-is-better (true/false/null), note, month arrow
    const row = (lab, a, b, fmt = pct, hb = true, note = '', ar = '') => {
      const key = curSec + '|' + String(lab).replace(/<[^>]*>/g, '').replace(/ⓘ/g, '').trim();
      // sample size from the note, e.g. "(3 of 12)", "(28 games)" → the biggest number; rows built on < 5 cases get no arrow
      const nums = (String(note).match(/\d+/g) || []).map(Number); const nS = nums.length ? Math.max(...nums) : Infinity;
      if (recording) { if (a != null && !isNaN(a) && nS >= 5) this._rec[key] = a; return ''; }
      const pv = nS >= 5 ? this._prev?.[key] : null;
      if (pv != null && a != null && !isNaN(a) && fmt !== String) {
        const d = a - pv, isP = fmt === pct, big = isP ? Math.abs(d) >= 1 : Math.abs(d) >= .1 && Math.abs(d) >= Math.abs(pv) * .03;
        if (big) { const good = hb == null ? null : (hb === 'score' ? d > 0 : (d > 0) === hb);
          ar = ` <span class="ins-d ${good == null ? '' : good ? 'ins-good' : 'ins-bad'}" title="vs the period before: ${fmt(pv)}">${d > 0 ? '▲' : '▼'}${isP ? Math.abs(Math.round(d)) : Math.abs(d).toFixed(1)}</span>`;
          if (good != null) this._chg.push({ lab: (curCard ? curCard + ' · ' : '') + (curSec ? curSec.replace(/<[^>]*>/g, '').replace(/\(.*\)/, '').trim() + ': ' : '') + String(lab).replace(/<[^>]*>/g, '').replace(/ⓘ/g, '').trim(), d, good, size: isP ? Math.abs(d) : Math.abs(d) / Math.max(.5, Math.abs(pv)) * 30, txt: isP ? Math.abs(Math.round(d)) + (fmt === pct ? '%' : '') : Math.abs(d).toFixed(1), up: d > 0 }); }
      }
      let cls = ''; if (hb === 'score') cls = scoreCls(a); else if (a != null && b != null && hb != null && !isNaN(a) && !isNaN(b) && Math.abs(a - b) >= (fmt === pct ? 2 : 0.15)) cls = (a > b) === hb ? 'ins-good' : 'ins-bad';
      return `<tr><td>${lab}${note ? ` <span class="muted">${note}</span>` : ''}</td><td class="${cls}">${fmt(a)}${ar}</td><td class="muted">${b === undefined ? '' : fmt(b)}</td></tr>`;
    };
    const tbl = (rows, peers = true, h1 = 'You') => `<table class="ins-t small"><tr><th></th><th>${h1}</th><th>${peers ? 'Peers' : ''}</th></tr>${rows.join('')}</table>`;
    const sec = t => { curSec = t; return `<tr class="ins-sec"><td colspan="3">${t}</td></tr>`; };
    const empty = '<div class="small muted">Fills in as your games get reviewed.</div>';
    for (const id of ['ins-acc', 'ins-mq', 'ins-tac', 'ins-op', 'ins-style', 'ins-like', 'ins-time']) if (!meta.reviewed) B(id).innerHTML = empty;
    const per = (S, k) => S.games ? S.cls[k] / S.games : null;
    if (meta.reviewed) {
      // ---- accuracy
      const tcRows = Object.entries(meta.byTc).sort((a, b) => b[1].length - a[1].length).map(([k, a]) => row(`${k[0].toUpperCase() + k.slice(1)}`, avg(a), undefined, pct, null, `(${a.length})`));
      const phA = k => X => harmMean(X.me.ph[k]);
      B('ins-acc').innerHTML = this.trendSvg(meta.trend) + tbl([
        row('<b>Overall</b>', avg(me.gameAcc), avg(pe.gameAcc), pct, true, '', arr(X => avg(X.me.gameAcc), true, pct)),
        sec('By phase'), row('Opening', harmMean(me.ph.open), harmMean(pe.ph.open), pct, true, '', arr(phA('open'), true, pct)), row('Middlegame', harmMean(me.ph.mid), harmMean(pe.ph.mid), pct, true, '', arr(phA('mid'), true, pct)), row('Endgame', harmMean(me.ph.end), harmMean(pe.ph.end), pct, true, '', arr(phA('end'), true, pct)),
        sec('Your prep'), row('While in your files', harmMean(me.inPrep), undefined, pct, null), row('First 10 moves after leaving them', harmMean(me.afterPrep), undefined, pct, null, '', arr(X => harmMean(X.me.afterPrep), true, pct)),
        sec('By color'), row('As White', avg(meta.byColor.w), undefined, pct, null, `(${meta.byColor.w.length})`), row('As Black', avg(meta.byColor.b), undefined, pct, null, `(${meta.byColor.b.length})`),
        sec('By time control'), ...tcRows,
        sec('By result'), row('Wins', avg(meta.byRes.W), undefined, pct, null, `(${meta.byRes.W.length})`), row('Draws', avg(meta.byRes.D), undefined, pct, null, `(${meta.byRes.D.length})`), row('Losses', avg(meta.byRes.L), undefined, pct, null, `(${meta.byRes.L.length})`)])
        + (this._prev ? '<div class="small muted">▲▼ = compared with the period just before (hover an arrow for the old value)</div>' : '');
      // ---- move quality
      const p100 = (S, ph) => rate(S.errPh[ph][0], S.errPh[ph][1]);
      const pieceName = { P: 'Pawn', N: 'Knight', B: 'Bishop', R: 'Rook', Q: 'Queen', K: 'King' };
      const fe = S => avg(S.firstErr.filter(x => x != null)), half = a => { const h = Math.floor(a.length / 2); return [avg(a.slice(0, h).filter(x => x != null)), avg(a.slice(h).filter(x => x != null))]; };
      B('ins-mq').innerHTML = tbl([
        sec('Per game'), ...CLS_KEYS.filter(k => k !== 'book').map(k => { const hb = ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(k) ? false : ['good', 'excellent'].includes(k) ? null : true; return row(`<span style="color:${CLS[k].color}">${CLS[k].icon}</span> ${CLS[k].label}`, per(me, k), per(pe, k), n1, hb, '', arr(X => per(X.me, k), hb)); }),
        sec('Clutch moments <span class="muted">(only one move keeps you in the game)</span>'), row('Found the only move', rate(me.om[0], me.om[1]), rate(pe.om[0], pe.om[1]), pct, true, `(${me.om[0]} of ${me.om[1]})`, arr(X => rate(X.me.om[0], X.me.om[1]), true, pct)),
        sec('Blunders per 100 moves'), ...['open', 'mid', 'end'].map((k, j) => row(['Opening', 'Middlegame', 'Endgame'][j], p100(me, k), p100(pe, k), n1, false, '', arr(X => p100(X.me, k), false))),
        sec('First mistake'), row('Average move of your first mistake', fe(me), fe(pe), n1, true, '', arr(X => fe(X.me), true)),
        row('Games with no mistake at all', rate(me.firstErr.filter(x => x == null).length, me.firstErr.length), rate(pe.firstErr.filter(x => x == null).length, pe.firstErr.length), pct, true),
        sec('Converting'), row('Winning positions converted', rate(me.conv[1], me.conv[0]), rate(pe.conv[1], pe.conv[0]), pct, true, `(${me.conv[1]} of ${me.conv[0]})`, arr(X => rate(X.me.conv[1], X.me.conv[0]), true, pct)),
        sec('Accuracy by piece moved'), ...['P', 'N', 'B', 'R', 'Q', 'K'].filter(k => me.pieceAcc[k]?.length).map(k => row(pieceName[k], harmMean(me.pieceAcc[k]), harmMean(pe.pieceAcc[k] || []), pct, true, `(${me.pieceAcc[k].length} moves${me.piece[k] ? ' · ' + me.piece[k] + ' mistakes' : ''})`)),
      ]);
      // ---- tactics by motif
      const TK = Object.entries(meta.tac).sort((a, b) => (b[1][0] + b[1][1] + b[1][2] + (b[1][3] || 0)) - (a[1][0] + a[1][1] + a[1][2] + (a[1][3] || 0)));
      B('ins-tac').innerHTML = TK.length ? `<table class="ins-t small ins-tt"><tr><th style="text-align:left">Motif</th><th title="tactics you played">Found</th><th title="tactics you had but didn't play">Missed</th><th title="found ÷ (found + missed)">Spotted</th><th title="how often your opponents spotted this tactic when they had it">Peers</th><th title="your opponent's tactics against you">Fell for</th></tr>${TK.map(([k, [f, m, x, pm]]) => { const sp = f + m ? f / (f + m) * 100 : null, pp = x + (pm || 0) ? x / (x + (pm || 0)) * 100 : null;
        // coloured against your peers for that type: hanging pieces are easy, discovered attacks are hard
        const cl = sp == null || pp == null || f + m < 3 || x + (pm || 0) < 3 ? '' : sp >= pp + 5 ? 'ins-good' : sp <= pp - 5 ? 'ins-bad' : 'ins-mid';
        return `<tr><td>${TAC_NAMES[k]}</td><td>${f}</td><td>${m}</td><td class="${cl}">${sp == null ? '—' : Math.round(sp) + '%'}</td><td class="muted">${pp == null ? '—' : Math.round(pp) + '%'}</td><td>${x}</td></tr>`; }).join('')}</table><div class="small muted"><b>Found</b> = you played it (punishing a mistake, or a Great/Brilliant move) · <b>Missed</b> = you had it and played something else · <b>Fell for</b> = your opponent played it against you · <b>Spotted</b> is coloured against your peers for the same type.</div>` : '<div class="small muted">No tactics found yet.</div>';
      // ---- openings: umbrellas, click to see variations
      if (!recording) this.renderOps(R);
      // ---- style
      const st = meta.struct; const sAcc = a => avg(a.map(x => x.acc).filter(v => v != null)); const sh = meta.sharp; const sw = avg(meta.swing);
      B('ins-style').innerHTML = tbl([
        sec('How you play'), row('Captures &amp; checks', rate(me.capChk[0], me.capChk[1]), rate(pe.capChk[0], pe.capChk[1]), pct, null, 'of moves'),
      ]) + tbl([
        sec('Position type (pawns left at move 15)'), ...[['open', 'Open'], ['semi', 'Semi-open'], ['closed', 'Closed']].map(([k, t]) => row(t, score(st[k].map(x => x.pt)), undefined, pct, 'score', `(${st[k].length} games${st[k].length ? ' · ' + pct(sAcc(st[k])) + ' accuracy' : ''})`)),
        sec('Queens at move 20'), row('Queens traded', score(meta.queens.off), undefined, pct, 'score', `(${meta.queens.off.length} games)`), row('Queens still on', score(meta.queens.on), undefined, pct, 'score', `(${meta.queens.on.length} games)`),
      ], false, 'Your score') + tbl([
        sec('How sharp your games are'),
        row('Lead changes per game <span class="muted">(winning ↔ losing)</span>', avg(sh.flips), undefined, n1, null),
        row('Kings castled on opposite sides', score(sh.oppCastle), undefined, pct, null, 'of games'),
        row('Games ending in checkmate', score(sh.mate), undefined, pct, null),
        row('Decisive games <span class="muted">(not drawn)</span>', score(sh.decisive), undefined, pct, null),
        row('Average game length', avg(sh.len), undefined, v => v == null ? '—' : Math.round(v) + ' moves', null),
        row('Average win-chance swing per move', sw, undefined, v => v == null ? '—' : v.toFixed(1) + '%', null, sw == null ? '' : sw < 3 ? '(calm)' : sw < 5.5 ? '(balanced)' : '(sharp)'),
      ], false, 'Your games');
      // ---- you play most like…
      if (!recording) B('ins-like').innerHTML = this.likeHtml(R, this.pool());
      // ---- time
      const sgn = v => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)) + 's'; const T = me.time, TP = pe.time; const sec2 = (A, ph) => A.ph[ph][1] ? A.ph[ph][0] / A.ph[ph][1] / 10 : null; const s1 = v => v == null ? '—' : v.toFixed(1) + 's';
      B('ins-time').innerHTML = meta.clockGames ? tbl([
        sec('Average time per move'), row('Opening', sec2(T, 'open'), sec2(TP, 'open'), s1, null), row('Middlegame', sec2(T, 'mid'), sec2(TP, 'mid'), s1, null), row('Endgame', sec2(T, 'end'), sec2(TP, 'end'), s1, null),
        sec('Time trouble <span class="muted">(under 10% of your starting time)</span>'), row('Moves made in time trouble', rate(T.low[0], T.low[0] + T.norm[0]), rate(TP.low[0], TP.low[0] + TP.norm[0]), pct, false, '', arr(X => rate(X.me.time.low[0], X.me.time.low[0] + X.me.time.norm[0]), false, pct)),
        row('Mistakes+blunders per 100 moves — in time trouble', rate(T.low[1], T.low[0]), rate(TP.low[1], TP.low[0]), n1, false), row('… with time to spare', rate(T.norm[1], T.norm[0]), rate(TP.norm[1], TP.norm[0]), n1, false),
        sec('Clock vs your opponent'), row('Clock lead after move 10', avg(meta.lead[10]), undefined, sgn, null, `(${meta.lead[10].length} games)`), row('Clock lead after move 20', avg(meta.lead[20]), undefined, sgn, null, `(${meta.lead[20].length} games)`),
        row('Score when ahead on the clock at move 20', score(meta.leadScore.ahead), undefined, pct, 'score', `(${meta.leadScore.ahead.length})`), row('… about even', score(meta.leadScore.even), undefined, pct, 'score', `(${meta.leadScore.even.length})`), row('… behind', score(meta.leadScore.behind), undefined, pct, 'score', `(${meta.leadScore.behind.length})`),
        sec('Time scrambles <span class="muted">(both under 1 min, equal position)</span>'), row('Your result', score(meta.scramble), undefined, pct, 'score', `(${meta.scramble.filter(x => x === 1).length}W · ${meta.scramble.filter(x => x === .5).length}D · ${meta.scramble.filter(x => x === 0).length}L)`),
        sec('Flagging'), row('Losses on time', rate(me.timeLoss, me.losses), rate(pe.timeLoss, pe.losses), pct, false, `(${me.timeLoss} of ${me.losses} losses)`),
      ]) + `<div class="small muted">${meta.clockGames} of ${meta.reviewed} reviewed games have clock data.</div>` : `<div class="small muted">No clock data yet — <b>fetch your games again</b> in My Games and the clock times come with them.</div>`;
    }
    // ---- mental game (mostly results — works even before any review)
    const { tilt, len, rating, when } = R;
    B('ins-mind').innerHTML = tbl([
      sec('Tilt <span class="muted">(next game within 3 hours)</span>'), row('Score after a loss', score(tilt.afterLoss), undefined, pct, 'score', `(${tilt.afterLoss.length} games)`), row('Score after a win', score(tilt.afterWin), undefined, pct, 'score', `(${tilt.afterWin.length} games)`),
      ...(meta.reviewed ? [sec('Resilience'), row('Score in games where you blundered', score(meta.blunderGames), undefined, pct, 'score', `(${meta.blunderGames.length})`), row('Score in clean games', score(meta.cleanGames), undefined, pct, 'score', `(${meta.cleanGames.length})`),
        row('Saved worse positions <span class="muted" title="Games where you were clearly worse (about 1.5–4.5 pawns down, for at least 2 of your moves) but never lost — and still drew or won">ⓘ</span>', rate(me.defend[1], me.defend[0]), rate(pe.defend[1], pe.defend[0]), pct, true, `(${me.defend[1]} of ${me.defend[0]} games where you were clearly worse ended in a draw or win)`, arr(X => rate(X.me.defend[1], X.me.defend[0]), true, pct)),
        row('Comebacks from lost positions <span class="muted" title="Games where you were losing (about 5+ pawns down, for at least 2 of your moves) — your score in them">ⓘ</span>', rate(me.comeback[1], me.comeback[0]), rate(pe.comeback[1], pe.comeback[0]), pct, true, `(score in ${me.comeback[0]} lost positions)`)] : []),
      sec('Game length'), row('Under 30 moves', score(len.short), undefined, pct, 'score', `(${len.short.length})`), row('30–50 moves', score(len.mid), undefined, pct, 'score', `(${len.mid.length})`), row('Over 50 moves', score(len.long), undefined, pct, 'score', `(${len.long.length})`),
      sec('Opponent rating'), row('Higher rated (+50)', score(rating.higher), undefined, pct, 'score', `(${rating.higher.length})`), row('About equal', score(rating.equal), undefined, pct, 'score', `(${rating.equal.length})`), row('Lower rated (−50)', score(rating.lower), undefined, pct, 'score', `(${rating.lower.length})`),
    ], meta.reviewed > 0, 'Your score');
    // ---- when you play best
    const wrow = (t, X) => `<tr><td>${t} <span class="muted">(${X.pts.length})</span></td><td class="${scoreCls(score(X.pts))}">${pct(score(X.pts))}</td><td>${pct(avg(X.acc))}</td></tr>`;
    const wt = rows => `<table class="ins-t small"><tr><th></th><th>Score</th><th>Accuracy</th></tr>${rows.join('')}</table>`;
    const DN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    B('ins-when').innerHTML = wt([sec('Time of day'), wrow('Morning <span class="muted">6–12</span>', when.tod.morning), wrow('Afternoon <span class="muted">12–5</span>', when.tod.afternoon), wrow('Evening <span class="muted">5–10</span>', when.tod.evening), wrow('Night <span class="muted">10–6</span>', when.tod.night),
      sec('Day of the week'), ...[1, 2, 3, 4, 5, 6, 0].filter(d => when.dow[d].pts.length).map(d => wrow(DN[d], when.dow[d])),
      sec('Session fatigue <span class="muted">(games under 45 min apart)</span>'), wrow('Games 1–3 of a session', when.sess.a), wrow('Games 4–5', when.sess.b), wrow('Game 6 and later', when.sess.c)]);
    if (!recording) { $('#ins-sum').innerHTML = this.summary(R); $$('[data-leak]', $('#ins-sum')).forEach(b => b.onclick = e => { e.stopPropagation(); const x = this._leaks?.[+b.dataset.leak]; if (x) openInAnalysis(x.sans, x.color); }); }
  },
  // 🎯 Train: jump to the matching drill (nothing when no drill fits)
  trainBtn(code) { return code ? ` <button class="ins-train" data-train="${esc(code)}" title="Practice this">🎯 Train</button>` : ''; },
  tacTrain(k) { if (ownPuzzles().some(p => p.motif === k)) return 'puz:' + k; const T = { fork: 'fork', pin: 'pin', skewer: 'skewer', disc: 'discoveredAttack', hang: 'hangingPiece', dbl: 'doubleCheck', brm: 'mate:backRankMate', mate: 'mate:mate', mattack: 'mate:mate', promo: 'mix' }; const t = T[k] || 'mix'; return t.startsWith('mate:') ? t : 'tac:' + t; },
  train(code) {
    const [sel, arg] = code.split(':'); const prac = !['daily'].includes(sel) && !sel.startsWith('file');
    if (sel === 'puz' && arg) Store.S.ownMotif = arg; if (sel === 'tac' && arg) Store.S.tacTheme = arg; if (sel === 'mate' && arg) Store.S.mateTheme = arg;
    Store.S.drillTab = prac ? 'prac' : 'open'; Store.save();
    switchView('drill'); Drill.sel = code.startsWith('file:') ? code : sel; Drill.renderPick(); Drill.renderProg(); Drill.start();
  },
  // two columns, each card goes into whichever column is shorter (order kept)
  // three W/D/L donuts: overall, as White, as Black (rated games of the picked period)
  // rating over the picked period, one line per time control (Dec 26)
  renderRating(games) {
    const el = $('#ins-rating'); if (!el) return;
    const C = { bullet: '#f0a050', blitz: '#f0c050', rapid: '#6ad08a', daily: '#6aa9ff', classical: '#c08cff', other: '#9aa3b5' };
    const by = {}; for (const g of games) { const r = +(g.my === 'w' ? g.wr : g.br); if (!r || !g.end) continue; (by[g.tc || 'other'] ||= []).push([g.end, r]); }
    const lines = Object.entries(by).filter(([, L]) => L.length >= 2).map(([k, L]) => [k, L.sort((a, b) => a[0] - b[0])]);
    if (!lines.length) { el.innerHTML = ''; return; }
    const all = lines.flatMap(([, L]) => L); const t0 = Math.min(...all.map(x => x[0])), t1 = Math.max(...all.map(x => x[0])); const lo = Math.min(...all.map(x => x[1])) - 15, hi = Math.max(...all.map(x => x[1])) + 15;
    const W = 600, H = 120, X = t => (t1 === t0 ? W / 2 : (t - t0) / (t1 - t0) * W), Y = r => H - (r - lo) / (hi - lo) * H;
    const fmtD = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const legend = lines.map(([k, L]) => { const a = L[0][1], b = L[L.length - 1][1]; return `<span style="color:${C[k] || C.other}">━ ${k[0].toUpperCase() + k.slice(1)} ${b}</span> <span class="muted">(${b - a >= 0 ? '+' : ''}${b - a})</span>`; }).join(' &nbsp; ');
    el.innerHTML = `<div class="small" style="margin-bottom:2px"><b>📈 Rating</b> &nbsp;${legend}</div>
      <svg viewBox="0 -4 ${W} ${H + 18}" style="width:100%;height:auto;display:block">
        <line x1="0" y1="${Y(hi - 15).toFixed(1)}" x2="${W}" y2="${Y(hi - 15).toFixed(1)}" stroke="#2a3140" stroke-dasharray="3 4"/><text x="2" y="${(Y(hi - 15) - 3).toFixed(1)}" fill="#7d8596" font-size="10">${hi - 15}</text>
        <line x1="0" y1="${Y(lo + 15).toFixed(1)}" x2="${W}" y2="${Y(lo + 15).toFixed(1)}" stroke="#2a3140" stroke-dasharray="3 4"/><text x="2" y="${(Y(lo + 15) - 3).toFixed(1)}" fill="#7d8596" font-size="10">${lo + 15}</text>
        ${lines.map(([k, L]) => `<polyline fill="none" stroke="${C[k] || C.other}" stroke-width="2" points="${L.map(([t, r]) => `${X(t).toFixed(1)},${Y(r).toFixed(1)}`).join(' ')}"/>`).join('')}
        <text x="0" y="${H + 13}" fill="#7d8596" font-size="10">${fmtD(t0)}</text><text x="${W}" y="${H + 13}" fill="#7d8596" font-size="10" text-anchor="end">${fmtD(t1)}</text>
      </svg>`;
  },
  renderWDL(games, prev) {
    const el = $('#ins-wdl'); if (!el) return;
    const res = g => { if (g.res === 'W') return 'w'; if (g.res === 'L') return 'l'; if (g.res === 'D') return 'd'; const r = g.result; if (r === '1/2-1/2') return 'd'; if (r === '1-0') return g.my === 'w' ? 'w' : 'l'; if (r === '0-1') return g.my === 'b' ? 'w' : 'l'; return g.res || null; };
    const cnt = L => { const c = { w: 0, d: 0, l: 0 }; for (const g of L) { const r = res(g); if (r) c[r]++; } c.n = c.w + c.d + c.l; return c; };
    const donut = (t, L, P) => {
      const c = cnt(L), p = cnt(P); const pc = k => c.n ? c[k] / c.n * 100 : 0;
      const R = 34, C = 2 * Math.PI * R; let off = 0;
      const seg = (k, col) => { const len = pc(k) / 100 * C; const h = len ? `<circle r="${R}" cx="45" cy="45" fill="none" stroke="${col}" stroke-width="14" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 45 45)"><title>${{ w: 'Won', d: 'Drawn', l: 'Lost' }[k]}: ${c[k]} game${c[k] === 1 ? '' : 's'}</title></circle>` : ''; off += len; return h; };
      const ar = k => { if (!p.n || p.n < 5 || c.n < 5) return ''; const d = Math.round(pc(k) - p[k] / p.n * 100); if (!d) return ''; const good = k === 'l' ? d < 0 : d > 0; return ` <span style="color:${k === 'd' ? 'var(--muted)' : good ? 'var(--good)' : 'var(--bad)'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>`; };
      return `<div class="wdl"><svg viewBox="0 0 90 90" width="90" height="90"><circle r="${R}" cx="45" cy="45" fill="none" stroke="var(--line)" stroke-width="14"/>${seg('w', '#81b64c')}${seg('d', '#9a9a9a')}${seg('l', '#e05a4f')}<text x="45" y="43" text-anchor="middle" font-size="16" font-weight="700" fill="currentColor">${c.n}</text><text x="45" y="58" text-anchor="middle" font-size="9" fill="currentColor" opacity=".7">games</text></svg>
        <div><b>${t}</b><div class="small"><span style="color:#81b64c">●</span> Won ${Math.round(pc('w'))}%${ar('w')}</div><div class="small"><span style="color:#9a9a9a">●</span> Drawn ${Math.round(pc('d'))}%${ar('d')}</div><div class="small"><span style="color:#e05a4f">●</span> Lost ${Math.round(pc('l'))}%${ar('l')}</div></div></div>`;
    };
    el.innerHTML = `<div class="wdl-row">${donut('Overall', games, prev)}${donut('As White', games.filter(g => g.my === 'w'), prev.filter(g => g.my === 'w'))}${donut('As Black', games.filter(g => g.my === 'b'), prev.filter(g => g.my === 'b'))}</div>`;
  },
  // ✨ Brilliants: every brilliant move you played in the period, with a mini board; Open jumps to it in Analyze
  renderBril(R) {
    const el = $('#ins-bril .ins-b'); if (!el) return;
    const B = [...(R.meta.bril || [])].sort((a, b) => b.g.end - a.g.end);
    const me = R.me, pe = R.pe; const rate = X => X.moves ? (X.cls.brilliant || 0) / X.moves * 1000 : 0;
    const rm = rate(me), rp = rate(pe);
    if (!B.length) { el.innerHTML = `<p class="muted small">No brilliant moves in the reviewed games of this period yet.${R.meta.reviewed ? '' : ' Reviewing your games will find them.'}</p>`; return; }
    const byM = {}; for (const b of B) { const m = new Date(b.g.end).toISOString().slice(0, 7); byM[m] = (byM[m] || 0) + 1; }
    const months = Object.entries(byM).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 12);
    el.innerHTML = `<div class="row small" style="gap:16px;margin-bottom:8px"><span><b>${B.length}</b> brilliant move${B.length === 1 ? '' : 's'}</span>
        <span>Per 1,000 moves: <b class="${rm >= rp ? "ins-good" : "ins-bad"}">${rm.toFixed(1)}</b> <span class="muted">(peers ${rp.toFixed(1)})</span></span>
        <span class="muted">${months.map(([m, n]) => `${new Date(m + '-15').toLocaleDateString(undefined, { month: 'short', year: '2-digit' })}: ${n}`).join(' · ')}</span></div>
      <div class="bril-list">${(this._brilAll ? B : B.slice(0, 12)).map(b => `<div class="bril-it">${(() => { const r = tryMove(b.fen, b.uci); return miniBoardHtml(r ? r.fen : b.fen, b.col, { from: b.uci?.slice(0, 2), to: b.uci?.slice(2, 4), cls: 'brilliant' }); })()}<div class="small"><b>${Math.ceil(b.ply / 2)}${b.ply % 2 ? '.' : '…'} ${esc(b.san)}!!</b><br>vs ${esc(Games.oppName(b.g))}<br><span class="muted">${new Date(b.g.end).toLocaleDateString()}</span><br><button class="small" data-bopen="${esc(b.g.id)}" data-ply="${b.ply}">Open</button></div></div>`).join('')}</div>
      ${!this._brilAll && B.length > 12 ? `<button class="small" id="bril-more">Show all ${B.length}</button>` : ''}`;
    $$('[data-bopen]', el).forEach(x => x.onclick = () => Games.openAt?.(x.dataset.bopen, +x.dataset.ply));
    $('#bril-more') && ($('#bril-more').onclick = () => { this._brilAll = true; this.renderBril(R); });
  },

  // the 3 biggest improvements and 3 biggest drops vs the period before
  renderChanges(ok) {
    const el = $('#ins-chg'); if (!el) return;
    const t = Store.S.insT || '90';
    if (t === 'all') { el.innerHTML = ''; return; }
    if (!ok) { el.innerHTML = '<div class="small muted" style="margin-top:6px">📈 Biggest changes appear once this period and the one before it each have 5+ reviewed games.</div>'; return; }
    const seen = new Set(); const C = this._chg.filter(x => { if (seen.has(x.lab)) return false; seen.add(x.lab); return x.size >= 3; });
    const up = C.filter(x => x.good).sort((a, b) => b.size - a.size).slice(0, 3), dn = C.filter(x => !x.good).sort((a, b) => b.size - a.size).slice(0, 3);
    const trainOf = lab => /Endgame/.test(lab) ? 'endgame' : /after leaving/.test(lab) ? 'prep' : /converted/.test(lab) ? 'egc' : /only move/.test(lab) ? 'tac' : /mates you missed/.test(lab) ? 'mate' : null;
    const li = x => `<li>${esc(x.lab)} <b class="${x.good ? 'ins-good' : 'ins-bad'}">${x.up ? '▲' : '▼'}${x.txt}</b>${x.good ? '' : this.trainBtn(trainOf(x.lab))}</li>`;
    el.innerHTML = up.length || dn.length ? `<div class="ins-sumg ins-chg"><div><b>📈 Most improved</b><ul>${up.map(li).join('') || '<li class="muted">—</li>'}</ul></div><div><b>📉 Slipped</b><ul>${dn.map(li).join('') || '<li class="muted">—</li>'}</ul></div></div><div class="small muted">Compared with the ${{ 7: '7 days', 30: '30 days', 90: '3 months', 365: 'year' }[t] || 'same length of time'} before.</div>` : '<div class="small muted" style="margin-top:6px">📈 No big changes vs the period before.</div>';
  },
  renderOps(R) {
    // already have a file (of that color) that contains this opening's position? then no 🤖
    const fileWith = (m, col) => { let fen; try { const c = new Chess(); for (const x of m) c.move(x); fen = c.fen(); } catch (e) { return null; } const h = (repIndex().get(fenKey(fen)) || []).find(h => h.file.color === col); return h ? h.file.id : null; };
    const haveLine = (m, col) => { let fen; try { const c = new Chess(); for (const x of m) c.move(x); fen = c.fen(); } catch (e) { return false; } return filesAt(fen, col).length > 0; };
    const el = $('#ins-op .ins-b'); if (!el) return; const open = this.opOpen ||= new Set(); const all = this.opAll ||= {};
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; const pct = v => v == null ? '—' : Math.round(v) + '%';
    const bl = []; // lines for the 🤖 build buttons
    const line = (name, X, sub, key, col) => { const sc = X.pts / X.n * 100, a = avg(X.acc), pa = avg(X.pacc); const vs = Object.keys(X.v || {}).length;
      const fid = sc < 47 && X.m?.length ? fileWith(X.m, col) : null;
      const bb = fid ? `<button class="ins-bb" data-train="file:${fid}" title="Drill your file for ${esc(name)}">🎯</button>` : sc < 47 && X.m?.length && !haveLine(X.m, col) ? `<button class="ins-bb" data-ob="${bl.push({ m: X.m, col }) - 1}" title="Build a file for ${esc(name)} with the AI builder">🤖</button>` : '';
      const va = X.m?.length ? ` <button class="ins-bb" data-oa="${bl.push({ m: X.m, col }) - 1}" title="See this opening in Analysis">🔍</button>` : '';
      return `<tr class="${sub ? 'ins-opv' : vs > 1 ? 'ins-opu' : ''}" ${key && vs > 1 ? `data-op="${esc(key)}"` : ''}><td>${sub ? '' : vs > 1 ? `<span class="ins-car">${open.has(key) ? '▾' : '▸'}</span>` : '<span class="ins-car"></span>'}${esc(name)}${va}${!sub && vs > 1 ? ` <span class="muted">${vs} variations</span>` : ''}</td><td>${X.n}</td><td class="${scoreCls(sc)}">${bb}${Math.round(sc)}%</td><td class="${a != null && pa != null ? (a - pa >= 2 ? 'ins-good' : pa - a >= 2 ? 'ins-bad' : '') : ''}">${pct(a)}</td><td class="muted">${pct(pa)}</td></tr>`; };
    let h = '';
    for (const col of ['w', 'b']) {
      const U = Object.entries(R.ops[col]).sort((a, b) => b[1].n - a[1].n); if (!U.length) continue;
      h += `<table class="ins-t small ins-op"><tr><th style="text-align:left">${col === 'w' ? '♔ As White' : '♚ As Black'}</th><th>Games</th><th>Score</th><th>Your acc.</th><th>Peers</th></tr>`;
      for (const [name, X] of U.slice(0, all[col] ? 99 : 8)) {
        const key = col + '|' + name; h += line(name, X, false, key, col);
        if (open.has(key) && Object.keys(X.v).length > 1) for (const [vn, V] of Object.entries(X.v).sort((a, b) => b[1].n - a[1].n)) h += line(vn, V, true, null, col);
      }
      h += '</table>' + (U.length > 8 ? `<button class="small" data-opall="${col}" style="margin:-2px 0 8px">${all[col] ? 'Show fewer' : `Show all ${U.length}`}</button>` : '');
    }
    el.innerHTML = (h || '<div class="small muted">No games from the starting position.</div>') + '<div class="small muted">Named from the moves played. Click an opening to see its variations; 🤖 builds a file for an opening you score under 47% in. Accuracy only counts reviewed games.</div>';
    $$('[data-oa]', el).forEach(b => b.onclick = e => { e.stopPropagation(); const x = bl[+b.dataset.oa]; openInAnalysis(x.m, x.col); });
    $$('[data-op]', el).forEach(r => r.onclick = e => { if (e.target.closest('[data-train],[data-ob],[data-oa]')) return; const k = r.dataset.op; open.has(k) ? open.delete(k) : open.add(k); this.renderOps(R); });
    $$('[data-opall]', el).forEach(b => b.onclick = () => { all[b.dataset.opall] = !all[b.dataset.opall]; this.renderOps(R); });
    $$('[data-ob]', el).forEach(b => b.onclick = e => { e.stopPropagation(); const x = bl[+b.dataset.ob]; Builder.open({ moves: movesText(x.m), color: x.col }); });
  },
  // ---- style match with famous players (rebuilt Dec 22) ----
  // 11 traits of HOW you play + your openings. Traits that differ between the two players of a game (sacrifices,
  // captures & checks, gambits, castling, storms, bishops, counterattacks, tension) are measured RELATIVE TO YOUR
  // OPPONENTS (players at your rating) — like ChessBase's Style Report compares with an average player. Traits of the
  // game itself (sharp, open, queens off) are compared with the average club game. The famous players were measured the
  // same way from ~40 of their serious games from their best years (relative to their own opponents / the average GM game).
  styleRaw(R) {
    const { me, meta } = R; const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; const S2 = meta.style, st = meta.struct, oc = st.open.length + st.closed.length, ng = Math.max(1, me.games);
    const sh = meta.sharp, q = meta.queens.off.length + meta.queens.on.length;
    return [
      meta.swing.length ? .5 * (avg(meta.swing) - 2) / 5 + .3 * avg(sh.oppCastle) / .3 + .2 * avg(sh.flips) / 1.5 : null, // 0 sharp (game)
      oc ? st.open.length / oc : null,                                                                                  // 1 open (game)
      (me.cls.brilliant + S2.exch.reduce((a, b) => a + b, 0)) / ng,                                                     // 2 sacrifices (vs peers)
      me.capChk[1] ? me.capChk[0] / me.capChk[1] : null,                                                                // 3 captures & checks
      q ? meta.queens.off.length / q : null,                                                                            // 4 queens off (game)
      avg(S2.gambit), avg(S2.castle), avg(S2.storm),                                                                    // 5 gambits, 6 castles early, 7 pawn storms
      S2.bxn.length ? -avg(S2.bxn) : null,                                                                              // 8 keeps bishops
      S2.counter[1] >= 10 ? S2.counter[0] / S2.counter[1] : null,                                                       // 9 counterattacks
      S2.tension[1] >= 10 ? 1 - S2.tension[0] / S2.tension[1] : null,                                                   // 10 keeps tension
    ];
  },
  // the same games seen from the opponents' side (for the "relative to your peers" traits)
  peerStats(games) {
    const key = games.map(g => g.id).join(',') + '|' + Object.keys(Store.data.gstats || {}).length;
    if (this._peerKey === key) return this._peerR;
    const flip = games.map(flipGame);
    this._peerKey = key; return this._peerR = insightStats(flip);
  },
  openingDist(games) {
    const d = { w: {}, b: {} }, n = { w: 0, b: 0 };
    for (const g of games) { let e; try { e = ecoOf(g); } catch (x) { } if (!e || !d[g.my]) continue; d[g.my][e.base] = (d[g.my][e.base] || 0) + 1; n[g.my]++; }
    for (const c of ['w', 'b']) for (const k in d[c]) d[c][k] /= n[c]; return d;
  },
  // position on the bar (0..1): 0.5 = like the reference, ±2 typical spreads reach the ends
  stylePos(raw, peer, ref) {
    return STYLE_T.map((T, i) => { const x = raw[i]; if (x == null) return .5; const d = T.k === 'peer' ? (peer?.[i] == null ? null : x - peer[i]) : x - ref[i]; return d == null ? .5 : Math.max(.02, Math.min(.98, .5 + d / (4 * T.sd))); });
  },
  likeHtml(R, games) {
    const { meta } = R; if (meta.reviewed < 5) return '<div class="small muted">Appears after 5+ reviewed games.</div>';
    const raw = this.styleRaw(R); const peer = this.styleRaw(this.peerStats(games || []));
    const t = this.stylePos(raw, peer, STYLE_T.map(T => T.club));
    const od = this.openingDist(games || []);
    const W = STYLE_T.map(T => T.w), WO = 1.5, wsum = W.reduce((a, b) => a + b, 0) + WO;
    const opSim = o => { let sw = 0, sb = 0; for (const k in o.w) sw += Math.min(o.w[k], od.w[k] || 0); for (const k in o.b) sb += Math.min(o.b[k], od.b[k] || 0); return (sw + sb) / 2; };
    const ranked = Object.entries(PSTYLE).map(([n, [d, v, o]]) => {
      const os = opSim(o); const dO = Math.max(0, Math.min(1, 1 - os / .5)) * .5; // sharing half your openings counts as a perfect opening match
      const dist = Math.sqrt((v.reduce((s, x, i) => s + W[i] * (t[i] - x) ** 2, 0) + WO * dO * dO) / wsum);
      return { n, v, d, o, os, sim: Math.max(1, Math.min(99, Math.round(100 * (1 - dist / STYLE_SPREAD)))) };
    }).sort((a, b) => b.sim - a.sim);
    const top = ranked[0];
    const shared = STYLE_T.map((T, i) => ({ i, d: Math.abs(t[i] - top.v[i]), v: t[i] })).filter(x => x.d < .12 && Math.abs(x.v - .5) > .15).sort((a, b) => Math.abs(b.v - .5) - Math.abs(a.v - .5)).slice(0, 3).map(x => STYLE_T[x.i].lab[x.v > .5 ? 1 : 0].toLowerCase());
    const com = c => Object.keys(top.o[c]).filter(k => (od[c][k] || 0) >= .1).slice(0, 2); const cw = com('w'), cb = com('b');
    const opTxt = [cw.length ? `with White you both often get the ${cw.join(' or the ')}` : '', cb.length ? `with Black ${cw.length ? '' : 'you both often get '}the ${cb.join(' or the ')}` : ''].filter(Boolean).join('; ');
    const scale = i => `<div class="ins-sc"><span>${STYLE_T[i].lab[0]}</span><div class="ins-scb"><i class="ins-me" style="left:${Math.round(t[i] * 100)}%" title="You"></i><i class="ins-pl" style="left:${Math.round(top.v[i] * 100)}%" title="${esc(top.n)}"></i></div><span>${STYLE_T[i].lab[1]}</span></div>`;
    return `<div style="font-size:18px;font-weight:700;margin:2px 0">${esc(top.n)} <span class="muted small">${top.sim}% style match</span></div>
      <div class="small">Known for ${top.d}.${shared.length ? ` You share: ${shared.join(', ')}.` : ''}${opTxt ? ` Openings: ${esc(opTxt)}.` : ''}</div>
      <div class="small muted" style="margin:6px 0 2px">Also close: ${ranked.slice(1, 4).map(x => `${esc(x.n)} (${x.sim}%)`).join(' · ')}</div>
      <div class="ins-scs">${STYLE_T.map((_, i) => scale(i)).join('')}</div>
      <div class="small muted"><span style="color:#6aa9ff">●</span> you &nbsp;<span style="color:#f0c050">▮</span> ${esc(top.n)}. The middle of each bar = a typical player at your level (for them: a typical grandmaster of their time). This compares <b>style</b> (how often you do things), not strength — just for fun.</div>`;
  },
  trendSvg(tr) {
    if (tr.length < 3) return '';
    const roll = (k) => tr.map((_, i) => { const w = tr.slice(Math.max(0, i - 4), i + 1).map(x => x[k]).filter(v => v != null); return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null; });
    const a = roll('me'), b = roll('pe'); const W = 420, H = 70; const lo = Math.max(0, Math.min(...a, ...b.filter(v => v != null)) - 5), hi = Math.min(100, Math.max(...a, ...b.filter(v => v != null)) + 5);
    const pts = arr => arr.map((v, i) => v == null ? '' : `${(i / (arr.length - 1) * W).toFixed(1)},${(H - (v - lo) / (hi - lo) * H).toFixed(1)}`).filter(Boolean).join(' ');
    return `<div class="small muted">Accuracy over your last ${tr.length} reviewed games <span style="color:#6aa9ff">━ you</span> <span style="color:#7d8596">┅ peers</span> (5-game average)</div><svg viewBox="0 0 ${W} ${H + 4}" style="width:100%;height:auto;display:block;margin:4px 0 8px"><polyline points="${pts(b)}" fill="none" stroke="#7d8596" stroke-width="1.5" stroke-dasharray="4 3"/><polyline points="${pts(a)}" fill="none" stroke="#6aa9ff" stroke-width="2.5"/><text x="0" y="10" font-size="9" fill="#9aa3b5">${Math.round(hi)}%</text><text x="0" y="${H}" font-size="9" fill="#9aa3b5">${Math.round(lo)}%</text></svg>`;
  },
  // plain-language strengths & weaknesses
  summary(R) {
    const { me, pe, meta, harmMean, tilt } = R; if (meta.reviewed < 3) return `<div class="small muted">Your strengths &amp; weaknesses summary appears after 3+ reviewed games.</div>`;
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const good = [], bad = [];
    const ph = { open: 'opening', mid: 'middlegame', end: 'endgame' };
    const diffs = Object.keys(ph).map(k => ({ k, d: (harmMean(me.ph[k]) ?? NaN) - (harmMean(pe.ph[k]) ?? NaN), n: me.ph[k].length })).filter(x => !isNaN(x.d) && x.n >= 10).sort((a, b) => b.d - a.d);
    if (diffs.length) { const t = diffs[0], w = diffs[diffs.length - 1]; if (t.d > 1) good.push(`Your <b>${ph[t.k]}</b> is your strongest phase (${t.d > 0 ? '+' : ''}${t.d.toFixed(0)}% accuracy vs peers).`); if (w.d < -1 && w !== t) bad.push(`Your <b>${ph[w.k]}</b> is your biggest leak (${w.d.toFixed(0)}% accuracy vs peers).${Insights.trainBtn(w.k === 'end' ? 'endgame' : w.k === 'open' ? 'daily' : 'tac')}`); }
    const ip = harmMean(me.inPrep), ap = harmMean(me.afterPrep); if (ip != null && ap != null && me.afterPrep.length >= 10) { if (ip - ap >= 8) bad.push(`Accuracy drops from <b>${Math.round(ip)}%</b> in your prep to <b>${Math.round(ap)}%</b> in the 10 moves after you leave it — extend your files a few moves deeper.${Insights.trainBtn('prep')}`); else good.push(`You play well after leaving your prep (${Math.round(ap)}%).`); }
    const rate = (a, b) => b ? a / b * 100 : null;
    const lowR = rate(me.time.low[1], me.time.low[0]), normR = rate(me.time.norm[1], me.time.norm[0]); if (lowR != null && normR != null && me.time.low[0] >= 15 && lowR > normR * 1.8) bad.push(`You make <b>${(lowR / Math.max(.1, normR)).toFixed(1)}×</b> more mistakes in time trouble — try spending less time early.`);
    const cv = rate(me.conv[1], me.conv[0]), cvp = rate(pe.conv[1], pe.conv[0]); if (cv != null && me.conv[0] >= 4 && pe.conv[0] >= 3) { if (cvp != null && cv < cvp - 10) bad.push(`You convert only <b>${Math.round(cv)}%</b> of winning positions (peers ${Math.round(cvp)}%).${Insights.trainBtn('egc')}`); else if (cvp != null && cv > cvp + 5) good.push(`Strong at finishing: you convert <b>${Math.round(cv)}%</b> of winning positions (peers ${Math.round(cvp)}%).`); }
    const tl = avg(tilt.afterLoss), tw = avg(tilt.afterWin); if (tl != null && tw != null && tilt.afterLoss.length >= 5 && tw - tl >= .12) bad.push(`You score <b>${Math.round(tl * 100)}%</b> right after a loss vs ${Math.round(tw * 100)}% after a win — a short break after a loss may help.`);
    const pc = Object.entries(me.piece).sort((a, b) => b[1] - a[1]); const tot = pc.reduce((a, b) => a + b[1], 0); const pn = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
    if (tot >= 10 && pc[0][1] / tot >= .3) bad.push(`<b>${Math.round(pc[0][1] / tot * 100)}%</b> of your mistakes are ${pn[pc[0][0]]} moves.`);
    const tf = (me.cls.brilliant + me.cls.great) / Math.max(1, me.games), tfp = (pe.cls.brilliant + pe.cls.great) / Math.max(1, pe.games); if (tf > tfp * 1.2 && tf >= .3) good.push(`You find more tactics than your peers (${tf.toFixed(1)} vs ${tfp.toFixed(1)} Brilliant/Great per game).`);
    const om = rate(me.om[0], me.om[1]), omp = rate(pe.om[0], pe.om[1]); if (om != null && omp != null && me.om[1] >= 8) { if (om >= omp + 8) good.push(`Clutch: you find the only move <b>${Math.round(om)}%</b> of the time (peers ${Math.round(omp)}%).`); else if (om <= omp - 8) bad.push(`You find the only move just <b>${Math.round(om)}%</b> of the time in critical moments (peers ${Math.round(omp)}%) — slow down when the position is sharp.${Insights.trainBtn('tac')}`); }
    const W = R.when; const sa = W.sess.a, sc = W.sess.c; if (sa.acc.length >= 5 && sc.acc.length >= 5 && avg(sa.acc) - avg(sc.acc) >= 4) bad.push(`Fatigue: your accuracy drops from <b>${Math.round(avg(sa.acc))}%</b> in the first 3 games of a session to <b>${Math.round(avg(sc.acc))}%</b> from game 6 on.`);
    const tods = Object.entries({ morning: 'mornings', afternoon: 'afternoons', evening: 'evenings', night: 'late at night' }).map(([k, t]) => ({ t, n: W.tod[k].pts.length, s: avg(W.tod[k].pts) })).filter(x => x.n >= 8).sort((a, b) => b.s - a.s);
    if (tods.length >= 2 && tods[0].s - tods[tods.length - 1].s >= .12) good.push(`You play best <b>${tods[0].t}</b> (${Math.round(tods[0].s * 100)}% score vs ${Math.round(tods[tods.length - 1].s * 100)}% ${tods[tods.length - 1].t}).`);
    const df = rate(me.defend[1], me.defend[0]), dfp = rate(pe.defend[1], pe.defend[0]); if (df != null && dfp != null && me.defend[0] >= 5 && df >= dfp + 10) good.push(`Tough defender: you hold <b>${Math.round(df)}%</b> of worse positions (peers ${Math.round(dfp)}%).`);
    { // the tactic type you spot least often compared with your peers
      const W = Object.entries(meta.tac).map(([k, [f, m, x, pm]]) => ({ k, n: f + m, sp: f + m ? f / (f + m) * 100 : null, pp: x + (pm || 0) >= 3 ? x / (x + (pm || 0)) * 100 : null })).filter(x => x.n >= 3 && x.sp != null && x.pp != null && x.sp <= x.pp - 10).sort((a, b) => (a.sp - a.pp) - (b.sp - b.pp));
      if (W[0]) bad.push(`You spot <b>${TAC_NAMES[W[0].k].toLowerCase()}s</b> only ${Math.round(W[0].sp)}% of the time (peers ${Math.round(W[0].pp)}%).${Insights.trainBtn(Insights.tacTrain(W[0].k))}`);
    }
    { const mm = rate(me.missedMate, me.mateChances), mp = rate(pe.missedMate, pe.mateChances); if (mm != null && mp != null && me.mateChances >= 4 && mm >= mp + 10) bad.push(`You miss <b>${Math.round(mm)}%</b> of forced mates (peers ${Math.round(mp)}%).${Insights.trainBtn('mate')}`); }
    const oa = avg(me.gameAcc), pa = avg(pe.gameAcc);
    const head = oa != null ? `<div style="margin-bottom:4px">Your accuracy: <b style="font-size:16px">${Math.round(oa)}%</b> <span class="muted">vs peers ${pa != null ? Math.round(pa) + '%' : '—'} · ${meta.reviewed} games</span></div>` : '';
    // Dec 24 opening leak: the same spot right after your file ends, where you keep losing
    { const L = this._leaks = openingLeaks(this.pool()); L.slice(0, 2).forEach((x, k) => bad.unshift(`<b>Opening leak:</b> after <span class="mono">${esc(x.line)}</span> your ${x.color === 'w' ? 'White' : 'Black'} file stops — you scored <b>${Math.round(x.score * 100)}%</b> in ${x.n} games from here. <button class="small" data-leak="${k}">📊 Open in Analysis</button>`)); }
    return head + `<div class="ins-sumg">${good.length ? `<div><b style="color:var(--good)">💪 Strengths</b><ul>${good.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}${bad.length ? `<div><b style="color:var(--blun)">🎯 Work on</b><ul>${bad.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}${!good.length && !bad.length ? '<div class="small muted">Nothing stands out yet — review more games.</div>' : ''}</div>`;
  },
};

// ===================================================================
// Practice (the second Drill tab): Left my prep, puzzles from your games, Lichess checkmate & tactics
// puzzles (live, rating-adjusted), and converting winning endgames against Stockfish.
// All of them play on the Drill board; Drill.onUser hands moves to Practice.move while one is running.
// ===================================================================
// ---- 📍 Left my prep: your file had a move here and you played something else ----
const PrepNb = {
  list() { return Store.data.prepnb ||= []; },
  active() { return practiceScope(this.list().filter(x => !x.mastered)); },
  due() { const now = Date.now(); return this.active().filter(x => x.due <= now); },
};
// 🚫 Opponents closed by Chess.com for fair-play violations: their games don't count anywhere (Insights, Weak spots,
// notebooks, Left my prep, own puzzles). Each opponent is checked once through Chess.com's public API and cached;
// opponents of the last 30 days are rechecked weekly (bans often come a few days after the game).
function isBanned(g) { const n = ((g.my === 'w' ? g.black : g.white) || '').toLowerCase(); return Store.data.oppSt?.[n]?.s === 'b'; }
const BanCheck = {
  busy: false,
  async run() {
    if (this.busy || !navigator.onLine) return; this.busy = true; const O = (Store.data.oppSt ||= {}); const now = Date.now(); let k = 0, newBan = 0;
    if (!Store.S.banV2) { for (const n in O) if (O[n].s === 'b') O[n].re = 1; Store.S.banV2 = 1; Store.save(); } // re-check everyone once under the fair-play-only rule
    try {
      const recent = now - 30 * DAY; const names = new Map();
      for (const g of Store.data.games || []) { if (/lichess/.test(g.url || '')) continue; const n = ((g.my === 'w' ? g.black : g.white) || '').toLowerCase(); if (!n) continue; names.set(n, Math.max(names.get(n) || 0, g.end || 0)); }
      const todo = [...names].filter(([n, end]) => { const o = O[n]; if (!o) return true; if (o.re) return true; if (o.s === 'b') return false; return end >= recent && now - o.t > 7 * DAY; }).sort((a, b) => ((O[b[0]]?.re ? 1 : 0) - (O[a[0]]?.re ? 1 : 0)) || b[1] - a[1]).slice(0, 150);
      for (const [n] of todo) {
        let r; try { r = await fetch('https://api.chess.com/pub/player/' + encodeURIComponent(n)); } catch (e) { break; }
        if (r.status === 429) break;
        if (r.ok) { const j = await r.json().catch(() => null); const st = String(j?.status || ''); const b = /fair_play/.test(st); /* Dec 26: only cheating closures; "closed:abuse" (behaviour) and voluntary closures keep their games */ if (b && O[n]?.s !== 'b') newBan++; O[n] = { s: b ? 'b' : 'ok', t: now }; }
        else if (r.status === 404 || r.status === 410) O[n] = { s: 'ok', t: now };
        if (++k % 20 === 0) Store.saveSoon(); await new Promise(z => setTimeout(z, 120));
      }
    } finally { this.busy = false; if (k) { Store.saveSoon(); if (newBan) { Insights._key = null; Games._dirty = true; } } }
  },
};
// harvesting your games into the practice lists runs a little at a time (30 ms slices), never as one long freeze
const Harvest = {
  until: Infinity, more: false, busy: null,
  over() { return performance.now() > this.until; },
  slice(fn, ms = 30) { this.until = performance.now() + ms; this.more = false; try { fn(); } finally { this.until = Infinity; } return this.more; },
  // run both harvests to the end in the background; then() when done (e.g. to refresh the Drill counts)
  run(then) {
    if (this.busy) { if (then) this.busy.then(then); return; }
    this.busy = (async () => {
      // read (parse) the games first, a slice at a time
      let t0 = performance.now(); for (const g of Store.data.games || []) { if (_fullGames.has(g.id)) continue; try { fullGame(g); } catch (e) { } if (performance.now() - t0 > 30) { await sleep(0); t0 = performance.now(); } }
      for (let i = 0; i < 2000; i++) { const a = this.slice(harvestEndgames), b = GameMoves.ready() ? this.slice(harvestPrep) : false; if (!a && !b) break; await sleep(0); } })()
      .finally(() => { this.busy = null; });
    if (then) this.busy.then(then);
  },
};
function harvestPrep() {
  const L = PrepNb.list(); const have = new Set(L.map(x => fenKey(x.fen) + x.color)); const idx = repIndex(); let added = 0;
  const sig = repSig() + '|' + awake(Store.data.files).length; if (harvestPrep.sig !== sig) { harvestPrep.sig = sig; harvestPrep.done = new Set(); } // files changed → look again
  for (const g of Store.data.games || []) {
    if (isBanned(g) || harvestPrep.done.has(g.id)) continue; if (Harvest.over()) { Harvest.more = true; break; } harvestPrep.done.add(g.id);
    let P; try { P = GameMoves.get(g); } catch (e) { continue; } if (!P || P.bad) continue;
    for (let i = 0; i < P.ucis.length; i++) {
      const fen = P.fens[i]; const hits = (idx.get(fenKey(fen)) || []).filter(h => h.file.color === g.my);
      if (!hits.length) break; // out of your files: nothing more to compare in this game
      if (stm(fen) !== g.my) continue;
      const moves = new Map(); for (const h of hits) for (const c of effNode(h.file.tree, h.node).children) { const n = h.file.tree.nodes[c]; if (n?.uci) moves.set(n.uci, { san: n.san, file: h.file.name }); }
      if (!moves.size) break; // your file ends here — nothing to drill
      if (moves.has(P.ucis[i])) continue; // you followed your file
      const k = fenKey(fen) + g.my;
      if (have.has(k)) { const ex = L.find(x => !x.gid && fenKey(x.fen) + x.color === k); if (ex) { ex.gid = g.id; ex.gend = g.end; } }
      if (!have.has(k)) { have.add(k); L.push({ id: uid(), added: Date.now(), box: 0, due: Date.now(), lapses: 0, fen, color: g.my, gid: g.id, gend: g.end, answers: [...moves.keys()], answerSans: [...moves.values()].map(v => v.san), src: 'prep', file: [...moves.values()][0].file, from: g.my === 'w' ? g.black : g.white, played: P.sans[i], gameEnd: g.end }); added++; }
      break;
    }
  }
  if (added) Store.saveSoon();
  return added;
}
// ---- puzzles ----
const LI_THEMES = {
  tac: [['mix', 'Mixed tactics'], ['fork', 'Forks'], ['pin', 'Pins'], ['skewer', 'Skewers'], ['discoveredAttack', 'Discovered attacks'], ['hangingPiece', 'Hanging pieces'], ['deflection', 'Deflection'], ['attraction', 'Attraction'], ['sacrifice', 'Sacrifices'], ['trappedPiece', 'Trapped pieces'], ['doubleCheck', 'Double check'], ['zugzwang', 'Zugzwang']],
  mate: [['mate', 'Any checkmate'], ['mateIn1', 'Mate in 1'], ['mateIn2', 'Mate in 2'], ['mateIn3', 'Mate in 3'], ['mateIn4', 'Mate in 4'], ['backRankMate', 'Back-rank mate'], ['smotheredMate', 'Smothered mate'], ['anastasiaMate', 'Anastasia\'s mate'], ['arabianMate', 'Arabian mate'], ['hookMate', 'Hook mate'], ['bodenMate', 'Boden\'s mate'], ['doubleBishopMate', 'Double bishop mate']],
};
const OWN_MOTIFS = [['all', 'All types'], ...Object.entries(TAC_NAMES).map(([k, v]) => [k, v])];
// your own missed tactics (from the Insights reviews): start one move before, solve from there
function ownPuzzles() {
  const key = [Store.data.games.length, Object.keys(Store.data.gstats || {}).length, Object.keys(Store.data.oppSt || {}).length].join('|');
  if (ownPuzzles.key === key && ownPuzzles.v) return ownPuzzles.v;
  // reading every game the first time is slow: do it in the background, show the last count meanwhile
  if (Store.data.games.some(g => Store.data.gstats?.[g.id] && !_fullGames.has(g.id))) { Harvest.run(() => { if (Cur === 'drill' && !Drill.active && !Practice.mode) Drill.onShow(); }); return ownPuzzles.v || []; }
  ownPuzzles.key = key; return ownPuzzles.v = ownPuzzlesCalc();
}
function ownPuzzlesCalc() {
  const out = [];
  for (const g of Store.data.games || []) {
    if (isBanned(g)) continue;
    const st = Store.data.gstats?.[g.id]; if (!st || st.h !== strHash(g.pgn)) continue;
    const P = fullGame(g); const n = Math.min(st.m.length, P.sans.length);
    for (let i = 2; i <= n; i++) {
      const a = st.m[i - 1]; const cls = CLS_KEYS[a[0]]; if (stm(P.fens[i - 1]) !== g.my || !a[3]) continue;
      const prevErr = ['mistake', 'blunder', 'miss'].includes(CLS_KEYS[st.m[i - 2][0]]);
      if (!(cls === 'miss' || (prevErr && ['mistake', 'blunder'].includes(cls)))) continue;
      const mo = tacticMotif(P.fens[i - 1], a[3], false); if (!mo) continue;
      out.push({ id: g.id + ':' + i, kind: 'own', motif: mo, pre: P.fens[i - 2], preUci: P.ucis[i - 2], fen: P.fens[i - 1], color: g.my, first: a[3], played: P.sans[i - 1], opp: g.my === 'w' ? g.black : g.white, end: g.end });
    }
  }
  return out;
}
function lastChesscomRating() { const G = [...(Store.data.games || [])].filter(g => g.end).sort((a, b) => b.end - a.end)[0]; return G ? +(G.my === 'w' ? G.wr : G.br) || null : null; }
// winning endgame positions for "Convert the win", easiest first — every one checked with Stockfish to be a forced win
const EG_LEVELS = [{"name": "Queen mate", "tip": "King and queen against a lone king: box the king in with your queen, bring your own king, then mate. Watch for stalemate!", "idea": "Use the queen a knight's move away from the enemy king to shrink its box, never leave it without a move, then walk your king up to help.", "fens": ["8/8/8/4k3/8/8/8/4K2Q w - - 0 1", "8/8/8/3k4/8/8/8/Q2K4 w - - 0 1", "8/8/8/3k4/8/8/8/3K2Q1 w - - 0 1", "8/8/8/4k3/8/8/8/1Q2K3 w - - 0 1", "8/8/3k4/8/8/8/1Q6/6K1 w - - 0 1", "8/8/4k3/8/8/8/6Q1/1K6 w - - 0 1", "8/8/2k5/8/8/8/Q7/5K2 w - - 0 1", "8/8/4k3/8/8/8/2Q5/7K w - - 0 1", "8/8/3k4/8/8/8/5Q2/K7 w - - 0 1", "8/8/5k2/8/8/8/7Q/2K5 w - - 0 1", "8/2k5/8/8/8/5K2/8/7Q w - - 0 1", "8/5k2/8/8/8/2K5/8/Q7 w - - 0 1", "8/1k6/8/8/8/4K3/8/6Q1 w - - 0 1", "8/6k1/8/8/8/3K4/8/1Q6 w - - 0 1", "1k6/8/8/8/4Q3/8/8/6K1 w - - 0 1", "6k1/8/8/8/3Q4/8/8/1K6 w - - 0 1", "k7/8/8/8/3Q4/8/8/5K2 w - - 0 1", "2k5/8/8/8/5Q2/8/8/7K w - - 0 1", "5k2/8/8/8/2Q5/8/8/K7 w - - 0 1", "7k/8/8/8/4Q3/8/8/2K5 w - - 0 1"]}, {"name": "Rook mate", "tip": "King and rook against a lone king: cut the king off along a rank or file, use opposition with your king, then check.", "idea": "Keep the rook cutting the king off. Put your king opposite theirs (one square between), then give a check along the edge; if they step away, take one more line with the rook.", "fens": ["8/8/8/4k3/8/8/8/R3K3 w - - 0 1", "8/8/8/3k4/8/8/8/3K3R w - - 0 1", "8/8/8/5k2/8/8/8/1R3K2 w - - 0 1", "8/8/8/2k5/8/8/8/2K3R1 w - - 0 1", "8/8/2k5/8/8/8/8/5RK1 w - - 0 1", "8/8/5k2/8/8/8/8/1KR5 w - - 0 1", "8/8/1k6/8/8/8/8/4RK2 w - - 0 1", "8/8/3k4/8/8/8/8/6RK w - - 0 1", "8/8/4k3/8/8/8/8/KR6 w - - 0 1", "8/8/6k1/8/8/8/8/2KR4 w - - 0 1", "6k1/8/8/8/3K4/8/8/7R w - - 0 1", "1k6/8/8/8/4K3/8/8/R7 w - - 0 1", "5k2/8/8/8/2K5/8/8/6R1 w - - 0 1", "2k5/8/8/8/5K2/8/8/1R6 w - - 0 1", "8/8/8/8/2k5/8/8/R6K w - - 0 1", "8/8/8/8/5k2/8/8/K6R w - - 0 1"]}, {"name": "Rule of the square", "tip": "Count the pawn's square: if the enemy king can't step into it, just run the pawn.", "idea": "Draw a square from the pawn to its promotion rank. If the defending king is outside it, push the pawn every move — then mate with the new queen.", "fens": ["8/8/8/8/1P6/8/k7/7K w - - 0 1", "8/8/8/8/6P1/8/7k/K7 w - - 0 1", "8/8/8/2P5/8/8/8/k5K1 w - - 0 1", "8/8/8/5P2/8/8/8/1K5k w - - 0 1", "8/8/8/3P4/8/8/8/1k5K w - - 0 1", "8/8/8/4P3/8/8/8/K5k1 w - - 0 1", "8/8/8/8/3P4/8/8/k6K w - - 0 1", "8/8/8/8/4P3/8/8/K6k w - - 0 1"]}, {"name": "King and pawn: opposition", "tip": "King in front of the pawn, take the opposition, reach the key squares.", "idea": "Lead with the king, not the pawn. Kings facing each other with one square between and the opponent to move = you have the opposition; use it to get your king to the squares in front of the pawn.", "fens": ["4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", "3k4/8/3K4/3P4/8/8/8/8 w - - 0 1", "5k2/8/5K2/5P2/8/8/8/8 w - - 0 1", "2k5/8/2K5/2P5/8/8/8/8 w - - 0 1", "8/4k3/8/3K4/3P4/8/8/8 w - - 0 1", "8/3k4/8/4K3/4P3/8/8/8 w - - 0 1", "8/3k4/8/2K5/2P5/8/8/8 w - - 0 1", "8/5k2/8/4K3/4P3/8/8/8 w - - 0 1", "8/2k5/8/3K4/3P4/8/8/8 w - - 0 1", "8/4k3/8/5K2/5P2/8/8/8 w - - 0 1"]}, {"name": "Queen vs pawn on the 7th", "tip": "Check and pin with the queen until the enemy king has to stand in front of its pawn, then bring your king one step closer.", "idea": "Every time their king blocks its own pawn, you get a free tempo: use it for a king move. Repeat until your king helps win the pawn and mate.", "fens": ["8/8/8/8/8/8/3pk3/K6Q w - - 0 1", "8/8/8/8/8/8/3kp3/Q6K w - - 0 1", "Q7/8/8/8/8/8/2Kp4/4k3 w - - 0 1", "7Q/8/8/8/8/8/4pK2/3k4 w - - 0 1", "1Q6/8/8/8/8/8/3Kp3/5k2 w - - 0 1", "6Q1/8/8/8/8/8/3pK3/2k5 w - - 0 1", "8/8/8/8/8/8/4pk2/K6Q w - - 0 1", "8/8/8/8/8/8/2kp4/Q6K w - - 0 1", "8/8/8/Q7/8/8/1pk5/6K1 w - - 0 1", "8/8/8/7Q/8/8/5kp1/1K6 w - - 0 1"]}, {"name": "Protected passed pawn", "tip": "A protected passed pawn ties the enemy king down — go and eat the other pawns with your king.", "idea": "Their king can't take your protected pawn and can't leave it. March your king to their remaining pawns, win them, then promote.", "fens": ["8/8/2k5/1pP5/1P6/8/5K2/8 w - - 0 1", "8/8/5k2/5Pp1/6P1/8/2K5/8 w - - 0 1", "8/8/1k6/pP6/P7/8/4K3/8 w - - 0 1", "8/8/3k4/2pP4/2P5/8/6K1/8 w - - 0 1", "8/8/4k3/4Pp2/5P2/8/1K6/8 w - - 0 1", "8/8/6k1/6Pp/7P/8/3K4/8 w - - 0 1", "8/3k4/8/2pP4/2P5/8/8/5K2 w - - 0 1", "8/4k3/8/4Pp2/5P2/8/8/2K5 w - - 0 1", "8/2k5/8/1pP5/1P6/8/8/4K3 w - - 0 1", "8/4k3/8/3pP3/3P4/8/8/6K1 w - - 0 1", "8/3k4/8/3Pp3/4P3/8/8/1K6 w - - 0 1", "8/5k2/8/5Pp1/6P1/8/8/3K4 w - - 0 1"]}, {"name": "Outside passed pawn", "tip": "Use the far-away passed pawn as a decoy: it drags their king away, then your king eats the other side.", "idea": "Push the outside passer when their king is near the other pawns; when their king runs to stop it, your king goes the other way and wins the pawns.", "fens": ["8/8/4k3/7p/P6P/4K3/8/8 w - - 0 1", "8/8/3k4/p7/P6P/3K4/8/8 w - - 0 1", "8/8/5k2/5p2/P4P2/5K2/8/8 w - - 0 1", "8/8/2k5/2p5/2P4P/2K5/8/8 w - - 0 1", "8/6k1/8/6p1/P5P1/6K1/8/8 w - - 0 1", "8/8/4k3/4p3/P3P3/4K3/8/8 w - - 0 1", "8/1k6/8/1p6/1P5P/1K6/8/8 w - - 0 1", "8/8/3k4/3p4/3P3P/3K4/8/8 w - - 0 1"]}, {"name": "Pawn breakthrough", "tip": "Three against three with kings far away: sacrifice to make a queen — start with the middle pawn.", "idea": "Push the middle pawn first (b6 or g6)! Whichever pawn takes it, the pawn next to it advances, and one pawn always gets through.", "fens": ["7k/ppp5/8/PPP5/8/8/8/7K w - - 0 1", "k7/5ppp/8/5PPP/8/8/8/K7 w - - 0 1"]}]; // basic endgames only (complex ones removed for now) — every position checked with Stockfish: a forced win, nothing hanging; mirrored/shifted copies for variety
const Practice = {
  // per-type puzzle rating (Lichess puzzles only); starts near your Chess.com rating (+250: puzzle ratings run higher)
  rating(cat) { const R = Store.S.puzR ||= {}; if (R[cat] == null) { const cr = +lastChesscomRating() || 1200; R[cat] = Math.max(800, Math.min(2600, Math.round(cr + 250))); } return R[cat]; },
  diffFor(cat) { const d = this.rating(cat) - 1500; return d < -450 ? 'easiest' : d < -150 ? 'easier' : d < 150 ? 'normal' : d < 450 ? 'harder' : 'hardest'; },
  async fetchBatch(cat, theme) {
    const url = `https://lichess.org/api/puzzle/batch/${encodeURIComponent(theme)}?nb=30&difficulty=${this.diffFor(cat)}`;
    const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error('Lichess answered ' + r.status);
    const j = await r.json(); return (j.puzzles || []).map(x => ({ id: x.puzzle.id, rating: x.puzzle.rating, themes: x.puzzle.themes || [], sol: x.puzzle.solution || [], pgn: x.game.pgn }));
  },
  // next Lichess puzzle closest to your rating, from a small stored batch (refilled from Lichess when low)
  async nextLichess(cat, theme) {
    const C = Store.data.puzCache ||= {}; const key = cat + ':' + theme; const seen = new Set(Store.data.puzSeen ||= []);
    let pool = (C[key] || []).filter(p => !seen.has(p.id));
    if (pool.length < 4) { try { pool = [...pool, ...(await this.fetchBatch(cat, theme)).filter(p => !seen.has(p.id))]; } catch (e) { if (!pool.length) throw e; } }
    const R = this.rating(cat); pool.sort((a, b) => Math.abs(a.rating - R) - Math.abs(b.rating - R));
    const p = pool.shift(); C[key] = pool.slice(0, 60); Store.saveSoon(); return p;
  },
  // turn a Lichess puzzle into: position before the opponent's last move, that move, then the solution
  prepLichess(p) {
    const c = new Chess(); const toks = p.pgn.split(/\s+/).filter(t => t && !/^\d+\.+$/.test(t)).map(t => t.replace(/^\d+\.+/, ''));
    const fens = [c.fen()], ucis = [];
    for (const t of toks) { let m; try { m = c.move(t); } catch (e) { break; } if (!m) break; ucis.push(m.from + m.to + (m.promotion || '')); fens.push(c.fen()); }
    let end = fens.length - 1;
    if (!tryMove(fens[end], p.sol[0]) && end > 0 && tryMove(fens[end - 1], p.sol[0])) end--; // pgn already without the last move
    return { id: p.id, kind: 'li', rating: p.rating, themes: p.themes, pre: fens[end - 1], preUci: ucis[end - 1], fen: fens[end], color: stm(fens[end]), sol: p.sol };
  },
  // ---------------- running a puzzle ----------------
  async startPuzzle(sel) {
    const D = Drill; D.stop(); D.nb = null; this.mode = 'puz'; this.sel = sel; D.active = false;
    const cat = sel === 'mate' ? 'mate' : sel === 'tac' ? 'tac' : 'own';
    $('#dr-status').innerHTML = '<span class="spin"></span> Loading a puzzle…'; $('#dr-msg').innerHTML = ''; $('#dr-from').style.display = 'none';
    let pz;
    try {
      if (cat === 'own') {
        const mot = Store.S.ownMotif || 'all'; const S = Store.data.puzOwn ||= {}; const now = Date.now();
        const all = ownPuzzles().filter(p => mot === 'all' || p.motif === mot);
        const due = all.filter(p => !S[p.id] || (!S[p.id].mastered && S[p.id].due <= now)).sort((a, b) => (S[a.id]?.due || 0) - (S[b.id]?.due || 0));
        if (!all.length) { $('#dr-status').innerHTML = '🧩 No puzzles from your games yet'; $('#dr-msg').innerHTML = 'They come from tactics you missed in your games. Open <b>My Games → 🔬 Insights</b> so your games get reviewed, and they show up here.'; this.mode = null; return; }
        if (!due.length) { $('#dr-status').innerHTML = '<span class="big-ok">🧩 All caught up 🎉</span>'; $('#dr-msg').innerHTML = `You've done every puzzle from your games${mot === 'all' ? '' : ' of this type'} for now — missed ones come back later.`; this.mode = null; return; }
        pz = due[0];
      } else {
        const theme = (cat === 'mate' ? Store.S.mateTheme : Store.S.tacTheme) || (cat === 'mate' ? 'mate' : 'mix');
        pz = this.prepLichess(await this.nextLichess(cat, theme));
      }
    } catch (e) { $('#dr-status').innerHTML = '⚠ Couldn\'t load a puzzle'; $('#dr-msg').innerHTML = `These puzzles come live from Lichess, so they need an internet connection. (${esc(e.message || String(e))})`; this.mode = null; return; }
    this.pz = { ...pz, cat, step: 0, fails: 0, mine: 0, ok: true };
    D.board.setOrientation(pz.color); D.board.setArrows([]); D.board.setMarks([]);
    // show the position one move earlier, then the opponent's move
    if (pz.pre && pz.preUci) { D.board.set(pz.pre, null, false, true); $('#dr-status').innerHTML = '🧩 Watch your opponent\'s move…'; await sleep(800); if (this.pz?.id !== pz.id) return; D.board.set(pz.fen, { from: pz.preUci.slice(0, 2), to: pz.preUci.slice(2, 4) }); Sound.forMove?.(pz.pre, pz.fen, { from: pz.preUci.slice(0, 2), to: pz.preUci.slice(2, 4) }); }
    else D.board.set(pz.fen, null, false, true);
    this.fen = pz.fen; D.active = true; D.waiting = false;
    const who = pz.color === 'w' ? 'White' : 'Black';
    const tag = cat === 'own' ? `from your game vs ${esc(pz.opp || '?')} · ${TAC_NAMES[pz.motif] || ''}` : `puzzle rating ${pz.rating} · your ${cat === 'mate' ? 'checkmate' : 'tactics'} rating ${this.rating(cat)}`;
    $('#dr-status').innerHTML = `🧩 Find the best move for ${who}`;
    this.paintMsg(tag);
  },
  learn() { return Store.S.puzMode === 'learn'; },
  // the controls under a puzzle: Rated / Learning switch, solution, best-move arrow (Learning), and the dashboard
  paintMsg(tag) {
    const pz = this.pz; if (!pz) return; this._tag = tag ?? this._tag; const L = this.learn();
    $('#dr-msg').innerHTML = `<div class="row small" style="gap:6px;align-items:center"><span class="seg pz-mode"><button data-pm="rated" class="${L ? '' : 'on'}" title="Counts for your rating. 2 wrong tries and the solution is shown (checkmate puzzles: keep trying).">Rated</button><button data-pm="learn" class="${L ? 'on' : ''}" title="Unlimited tries, best-move arrow, no rating change">Learning</button></span>
        <span class="muted">${this._tag}</span></div>
      <div class="row" style="margin-top:6px;gap:6px"><button class="small" id="pz-give">👁 View solution</button>${L ? `<button class="small${this.arrow ? ' on' : ''}" id="pz-arrow">🏹 ${this.arrow ? 'Hide' : 'Show'} best move</button>` : ''}</div>
      ${this.dash()}`;
    $('#pz-give').onclick = () => this.giveUp();
    $$('[data-pm]').forEach(b => b.onclick = () => { if (Store.S.puzMode === b.dataset.pm) return; Store.S.puzMode = b.dataset.pm; Store.save(); if (b.dataset.pm === 'learn' && this.pz) this.pz.ok = false; this.arrow = false; Drill.board.setArrows([]); this.paintMsg(); });
    $('#pz-arrow') && ($('#pz-arrow').onclick = async () => { this.arrow = !this.arrow; await this.showArrow(); this.paintMsg(); });
  },
  async bestNow() { const pz = this.pz; if (!pz) return null; return pz.kind === 'li' ? pz.sol[pz.step] : pz.step === 0 ? pz.first : (await ENG.eval.queue(this.fen, { depth: 14 })).best; },
  async showArrow() { const pz = this.pz; if (!pz) return; if (!this.arrow || !this.learn()) { Drill.board.setArrows([]); return; } pz.ok = false; const u = await this.bestNow(); if (u && this.pz === pz) Drill.board.setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'g' }]); },
  // puzzle dashboard: rating and success rate per type
  dash() {
    const P = Store.data.puzStats ||= {}; const row = (k, t, r) => { const x = P[k] || { n: 0, ok: 0 }; return `<span><b>${t}</b>${r ? ' ' + r : ''} · ${x.n ? Math.round(x.ok / x.n * 100) + '% of ' + x.n : 'none yet'}</span>`; };
    return `<div class="row small muted pz-dash" style="gap:14px;margin-top:8px;padding-top:6px;border-top:1px solid #262c37">📊 ${row('mate', '♚ Checkmate', this.rating('mate'))}${row('tac', '⚔ Tactics', this.rating('tac'))}${row('own', '🧩 From your games')}</div>`;
  },
  async move(uci) {
    const D = Drill, pz = this.pz; if (!pz || !D.active || D.waiting) return;
    const m = tryMove(this.fen, uci); if (!m) return;
    D.waiting = true;
    const ok = await this.checkMove(uci);
    if (this.pz !== pz) return;
    if (!ok) {
      // Lichess-style: the wrong move stays on the board for a moment, then goes back
      pz.fails++; pz.ok = false; Sound.bad?.(); this.lastWrong = { fen: this.fen, uci };
      D.board.set(m.fen, { from: uci.slice(0, 2), to: uci.slice(2, 4) }); D.board.setMarks([uci.slice(2, 4)]);
      $('#dr-status').innerHTML = `<span style="color:var(--blun)">✗ That's not it</span> — try something else`;
      await sleep(1000); if (this.pz !== pz) return;
      D.board.set(this.fen); D.board.setMarks([]); await this.showArrow();
      if (!this.learn() && pz.cat !== 'mate' && pz.fails >= 2) { $('#dr-status').innerHTML = '<span style="color:var(--blun)">✗ Two wrong tries</span> — here\'s the solution'; await sleep(500); return this.giveUp(); }
      D.waiting = false; return;
    }
    D.board.setMarks([]); D.board.setArrows([]); const f0 = this.fen; this.fen = tryMove(this.fen, uci).fen; D.board.set(this.fen, { from: uci.slice(0, 2), to: uci.slice(2, 4) }); Sound.forMove?.(f0, this.fen, { from: uci.slice(0, 2), to: uci.slice(2, 4) });
    pz.mine++; pz.step++;
    if (await this.solved()) return this.finish(true);
    // opponent's reply
    $('#dr-status').innerHTML = '✓ Good — keep going…'; await sleep(450); if (this.pz !== pz) return;
    const rep = pz.kind === 'li' ? pz.sol[pz.step] : (await ENG.eval.queue(this.fen, { depth: 14 })).best;
    if (!rep) return this.finish(true);
    const f1 = this.fen; const r = tryMove(this.fen, rep); if (!r) return this.finish(true); this.fen = r.fen; pz.step++; D.board.set(this.fen, { from: rep.slice(0, 2), to: rep.slice(2, 4) }); Sound.forMove?.(f1, this.fen, { from: rep.slice(0, 2), to: rep.slice(2, 4) });
    D.waiting = false; $('#dr-status').innerHTML = `🧩 Your move again`; await this.showArrow();
  },
  async checkMove(uci) {
    const pz = this.pz;
    if (tryMove(this.fen, uci)?.fen && new Chess(tryMove(this.fen, uci).fen).isCheckmate()) return true; // any mate is right
    if (pz.kind === 'li') return uci === pz.sol[pz.step];
    // your own puzzles: the engine's move, or one that keeps (almost) the same winning chances
    const want = pz.step === 0 ? pz.first : null;
    if (uci === want) return true;
    const r = await ENG.eval.queue(this.fen, { depth: 14, multipv: 3 }); const sg = pz.color === 'w' ? 1 : -1;
    const best = winPct(sg * evalCp(r.lines[0])); const hit = r.lines.find(l => l.pv?.[0] === uci);
    if (r.best === uci) return true;
    return !!hit && winPct(sg * evalCp(hit)) >= best - 3;
  },
  async solved() {
    const pz = this.pz;
    if (pz.kind === 'li') return pz.step >= pz.sol.length;
    if (new Chess(this.fen).isCheckmate()) return true;
    if (pz.mine >= 3) return true;
    const r = await ENG.eval.queue(this.fen, { depth: 12 }); const sg = pz.color === 'w' ? 1 : -1;
    return winPct(sg * evalCp(r.lines[0])) >= 92;
  },
  async giveUp() {
    const D = Drill, pz = this.pz; if (!pz) return; pz.ok = false; D.waiting = true;
    const line = pz.kind === 'li' ? pz.sol.slice(pz.step) : [pz.step === 0 ? pz.first : (await ENG.eval.queue(this.fen, { depth: 14 })).best].filter(Boolean);
    D.board.setArrows([]); D.board.setMarks([]); $('#dr-status').innerHTML = '👁 Solution…';
    for (const u of line) { if (this.pz !== pz) return; const r = tryMove(this.fen, u); if (!r) break; const f0 = this.fen; this.fen = r.fen; D.board.set(this.fen, { from: u.slice(0, 2), to: u.slice(2, 4) }); Sound.forMove?.(f0, this.fen, { from: u.slice(0, 2), to: u.slice(2, 4) }); await sleep(900); }
    this.finish(false);
  },
  finish(ok) {
    const D = Drill, pz = this.pz; if (!pz) return; D.active = false; D.waiting = false; const solved = ok && pz.ok;
    let note = ''; const learn = this.learn(); this.arrow = false; D.board.setArrows([]);
    if (!learn) { const P = (Store.data.puzStats ||= {}); const x = P[pz.cat] ||= { n: 0, ok: 0 }; x.n++; if (solved) x.ok++; }
    if (learn) { if (pz.kind === 'li') (Store.data.puzSeen ||= []).push(pz.id); note = ' · Learning mode (no rating change)'; }
    else if (pz.kind === 'li') {
      const R = this.rating(pz.cat), exp = 1 / (1 + Math.pow(10, (pz.rating - R) / 400)), d = Math.round(24 * ((solved ? 1 : 0) - exp));
      Store.S.puzR[pz.cat] = R + d; (Store.data.puzSeen ||= []).push(pz.id); if (Store.data.puzSeen.length > 3000) Store.data.puzSeen.splice(0, 1000);
      note = ` · rating ${R + d} (${d >= 0 ? '+' : ''}${d})`;
    } else {
      const S = Store.data.puzOwn ||= {}; const e = S[pz.id] ||= { box: 0, due: 0 };
      if (learn) { if (!S[pz.id].box && !solved) e.due = Date.now() + DAY; }
      else if (solved) { e.box++; e.due = Date.now() + BOX_INT[Math.min(6, e.box)] * DAY; if (e.box >= 4) e.mastered = true; } else { e.box = 0; e.due = Date.now() + DAY; }
    }
    Store.save(); if (solved) Sound.brilliant?.();
    $('#dr-status').innerHTML = solved ? `<span class="big-ok">✓ Solved</span>${note}` : ok && learn ? `<span class="big-ok">✓ Done</span>${note}` : `<span style="color:var(--blun)">✗ Missed</span>${note}${pz.kind === 'own' && !learn ? ' — it comes back tomorrow' : ''}`;
    $('#dr-msg').innerHTML = `<button class="small primary" id="pz-next">Next puzzle ▸</button>${this.dash()}`;
    $('#pz-next').onclick = () => this.startPuzzle(this.sel);
  },
  // ---------------- converting winning endgames vs Stockfish ----------------
  async startEg(level) {
    const D = Drill; D.stop(); D.nb = null; this.pz = null; this.mode = 'eg';
    const prog = Store.data.egc ||= { unlocked: 0, wins: {} };
    const lv = EG_LEVELS[level ?? Math.min(prog.unlocked, EG_LEVELS.length - 1)]; const fen = lv.fens[Math.floor(Math.random() * lv.fens.length)];
    this.eg = { lv: EG_LEVELS.indexOf(lv), fen, color: stm(fen), plies: 0, lowRun: 0 };
    { const r0 = await ENG.eval.queue(fen, { depth: 14 }); this.eg.w0 = winPct((stm(fen) === 'w' ? 1 : -1) * evalCp(r0.lines[0])); }
    D.board.setOrientation(this.eg.color); D.board.set(fen, null, false, true); D.board.setArrows([]); this.fen = fen;
    D.active = true; D.waiting = false;
    $('#dr-status').innerHTML = `♚ <b>${esc(lv.name)}</b> — win it against Stockfish (full strength)`;
    $('#dr-msg').innerHTML = `<div class="small">📌 ${esc(lv.tip)}</div><div class="small muted">A draw counts as a fail. Stuck? 💡 Hint shows the idea, then the piece, then the move.</div><div class="small" id="eg-hint" style="margin-top:4px"></div><div class="small" id="eg-tb" style="margin-top:4px"></div><button class="small" id="eg-quit" style="margin-top:6px">Give up</button>`;
    $('#eg-quit').onclick = () => this.egEnd(false, 'You gave up.');
  },
  async egMove(uci) {
    const D = Drill, E = this.eg; if (!E || !D.active || D.waiting) return;
    const r = tryMove(this.fen, uci); if (!r) return;
    D.waiting = true; const f0 = this.fen; E.prevFen = f0; E.lastUci = uci; this.fen = r.fen; D.board.set(this.fen, { from: uci.slice(0, 2), to: uci.slice(2, 4) }); Sound.forMove?.(f0, this.fen, { from: uci.slice(0, 2), to: uci.slice(2, 4) }); E.plies++;
    D.board.setArrows([]); D.board.setMarks([]); if (E.hints) { E.hints = 0; $('#eg-hint') && ($('#eg-hint').innerHTML = ''); }
    const T = await this.tb(this.fen); if (this.eg !== E) return;
    if (T && $('#eg-tb')) {
      // the tablebase's verdict is from the side to move (Stockfish's side): "loss" = you're still winning
      const c = T.category; const n = T.dtm != null ? Math.ceil(Math.abs(T.dtm) / 2) : null;
      $('#eg-tb').innerHTML = c === 'loss' || c === 'maybe-loss' || c === 'syzygy-loss' ? `<span style="color:var(--good)">✓ Still winning${n ? ` — mate in ${n}` : ''}</span> <span class="muted">(tablebase)</span>`
        : c === 'draw' || c === 'blessed-loss' || c === 'cursed-win' ? `<span style="color:var(--blun)">⚠ That move threw away the win — it's a draw now</span> <span class="muted">(tablebase)</span>`
        : c === 'win' ? `<span style="color:var(--blun)">⚠ That move loses</span> <span class="muted">(tablebase)</span>` : '';
      if (c === 'draw' || c === 'blessed-loss' || c === 'cursed-win') { await sleep(400); return this.egEnd(false, 'The win slipped away — that position is a draw (tablebase).'); }
    }
    if (await this.egCheck()) return;
    await sleep(300); if (this.eg !== E) return;
    const best = await this.egDefend(this.fen); if (this.eg !== E) return;
    const f1 = this.fen; const r2 = tryMove(this.fen, best); if (!r2) { D.waiting = false; return; } this.fen = r2.fen; D.board.set(this.fen, { from: best.slice(0, 2), to: best.slice(2, 4) }); Sound.forMove?.(f1, this.fen, { from: best.slice(0, 2), to: best.slice(2, 4) }); E.plies++;
    if (await this.egCheck()) return;
    D.waiting = false;
  },
  async egCheck() {
    const E = this.eg; const c = new Chess(this.fen);
    if (c.isCheckmate()) { this.egEnd(stm(this.fen) !== E.color, stm(this.fen) !== E.color ? 'Checkmate — converted! 🎉' : 'You got mated.'); return true; }
    if (c.isDraw() || c.isStalemate() || c.isThreefoldRepetition() || c.isInsufficientMaterial()) { this.egEnd(false, c.isStalemate() ? 'Stalemate — that\'s a draw.' : 'Draw.'); return true; }
    if (E.plies >= 150) { this.egEnd(false, 'Too many moves — the 50-move rule would save your opponent.'); return true; }
    // the win slipped away for good: the engine's edge fell well below where the position started, for 4 of your moves in a row
    if (stm(this.fen) !== E.color) { const r = await ENG.eval.queue(this.fen, { depth: 14 }); const sg = E.color === 'w' ? 1 : -1; const w = winPct(sg * evalCp(r.lines[0])); E.lowRun = w < Math.max(52, Math.min(75, E.w0 - 15)) ? E.lowRun + 1 : 0; if (E.lowRun >= 4) { this.egEnd(false, 'The win slipped away — it\'s not winning anymore.'); return true; } }
    return false;
  },
  egEnd(won, text) {
    const D = Drill, E = this.eg; if (!E) return; D.active = false; D.waiting = false; D.board.setArrows([]); D.board.setMarks([]);
    const prog = Store.data.egc ||= { unlocked: 0, wins: {} };
    if (won) { prog.wins[E.lv] = (prog.wins[E.lv] || 0) + 1; if (E.lv >= prog.unlocked && E.lv < EG_LEVELS.length - 1) prog.unlocked = E.lv + 1; Sound.brilliant?.(); }
    Store.save();
    $('#dr-status').innerHTML = won ? `<span class="big-ok">✓ ${esc(text)}</span>` : `<span style="color:var(--blun)">✗ ${esc(text)}</span>`;
    $('#dr-msg').innerHTML = `<button class="small primary" id="eg-again">${won ? 'Next level ▸' : 'Try again'}</button> <button class="small" id="eg-same">Same level, new position</button>`;
    $('#eg-again').onclick = () => this.startEg(won ? Math.min(E.lv + 1, EG_LEVELS.length - 1) : E.lv);
    $('#eg-same').onclick = () => this.startEg(E.lv);
    this.eg = null;
  },
  // hint: highlight the piece to move (a puzzle with a hint no longer counts as solved cleanly)
  async hint() {
    if (this.mode === 'eg') {
      // 3 levels: the idea in words → the piece to move → the best move as an arrow
      const E = this.eg; if (!E) return; E.hints = (E.hints || 0) + 1; const lv = EG_LEVELS[E.lv];
      if (E.hints === 1) { $('#eg-hint').innerHTML = `💡 <b>Idea:</b> ${esc(lv.idea || lv.tip)}`; return; }
      const b = await this.egBest(); if (!b || this.eg !== E) return;
      if (E.hints === 2) { Drill.board.setMarks([b.slice(0, 2)]); $('#eg-hint').innerHTML = `💡 <b>Idea:</b> ${esc(lv.idea || lv.tip)}<br>💡 Move the highlighted piece.`; return; }
      Drill.board.setArrows([{ from: b.slice(0, 2), to: b.slice(2, 4), color: 'g' }]); $('#eg-hint').innerHTML = `💡 Best move: <b>${esc(tryMove(this.fen, b)?.san || b)}</b>`; E.hints = 2; return;
    }
    const pz = this.pz; if (!pz) return; pz.ok = false;
    const u = pz.kind === 'li' ? pz.sol[pz.step] : pz.step === 0 ? pz.first : (await ENG.eval.queue(this.fen, { depth: 14 })).best;
    if (u) Drill.board.setMarks([u.slice(0, 2)]);
  },
  // Lichess tablebase (exact for 7 pieces or fewer); null when offline → the engine answers
  async tb(fen) {
    if (!navigator.onLine || this._tbOff > Date.now()) return null;
    try { const r = await fetch('https://tablebase.lichess.ovh/standard?fen=' + encodeURIComponent(fen)); if (!r.ok) throw 0; return await r.json(); } catch (e) { this._tbOff = Date.now() + 60e3; return null; }
  },
  // the computer's reply when it is defending: among the moves that hold out just as well (same result),
  // the most natural / forcing one — take what's offered, then checks — instead of the one that only delays
  // mate the longest (e.g. after b6! it takes on b6, like a human would)
  async egDefend(fen = this.fen) {
    const t = await this.tb(fen);
    const forcing = M => M.find(x => /x/.test(x.san || '')) || M.find(x => /\+/.test(x.san || '')) || M[0];
    if (t?.moves?.length) {
      const c0 = t.moves[0].category; const same = t.moves.filter(x => x.category === c0);
      return forcing(same.map(x => ({ ...x, san: x.san || tryMove(fen, x.uci)?.san })))?.uci || t.moves[0].uci;
    }
    const r = await ENG.eval.queue(fen, { depth: 16, multipv: 4 }); if (!r?.lines?.length) return r?.best;
    const sd = stm(fen) === 'w' ? 1 : -1; const w0 = winPct(sd * evalCp(r.lines[0]));
    // replies whose result is no worse in practice: within 3% win chance, or both are lost anyway (< 3%)
    const ok = r.lines.filter(l => { const w = winPct(sd * evalCp(l)); return w0 - w <= 3 || (w0 < 3 && w < 3); }).map(l => ({ uci: l.pv[0], san: tryMove(fen, l.pv[0])?.san || '' }));
    return forcing(ok)?.uci || r.best;
  },
  async egBest(fen = this.fen) { const t = await this.tb(fen); if (t?.moves?.length) return t.moves[0].uci; return (await ENG.eval.queue(fen, { depth: 18 })).best; },
  onUser(uci) { if (this.mode === 'eg') return this.egMove(uci); return this.move(uci); },
  running() { return (this.mode === 'puz' && !!this.pz) || (this.mode === 'eg' && !!this.eg); },
  stop() { this.mode = null; this.pz = null; this.eg = null; },
};

const Views = { scout: Scout, home: Home, rep: Rep, lib: Library, drill: Drill, play: Play, ana: Ana, games: Games, ins: Insights };
let Cur = 'home';
// Collapsible + movable cards in a side column. Each card's title bar gets ▾ (collapse) and ▲ (move up);
// order and collapsed state are remembered per column (Store.S.panels[key]).
function panelize(side, key) {
  if (!side) return;
  // panels that redraw their own title bar (engine, explorer…) get their ▾ / ▲ buttons back automatically
  if (!side._mo) { side._mo = new MutationObserver(() => { if (side._pz) return; side._pz = true; queueMicrotask(() => { side._pz = false; if (side.isConnected) panelize(side, key); }); }); side._mo.observe(side, { childList: true, subtree: true }); }
  const P = (Store.S.panels = Store.S.panels || {})[key] = Store.S.panels[key] || { order: [], col: {} };
  const cards = [...side.children].filter(c => c.classList.contains('card') && c.id);
  if (!side._ordered) { side._ordered = true; for (const id of P.order) { const c = document.getElementById(id); if (c && c.parentNode === side) side.append(c); } for (const c of cards) if (!P.order.includes(c.id)) side.append(c); }
  for (const c of [...side.children]) {
    if (!c.classList.contains('card') || !c.id) continue;
    c.classList.toggle('collapsed', !!P.col[c.id]);
    const h = c.querySelector(':scope > h3'); if (!h || h.querySelector('.pnl-c')) continue;
    const cb = document.createElement('button'); cb.className = 'pnl-c'; cb.title = 'Collapse / expand'; cb.textContent = '▾';
    const ub = document.createElement('button'); ub.className = 'pnl-u'; ub.title = 'Move this panel up'; ub.textContent = '▲';
    const save = () => { P.order = [...side.children].filter(x => x.classList.contains('card') && x.id).map(x => x.id); Store.save(); };
    cb.onclick = e => { e.stopPropagation(); P.col[c.id] = !P.col[c.id]; c.classList.toggle('collapsed', !!P.col[c.id]); Store.save(); };
    ub.onclick = e => { e.stopPropagation(); let prev = c.previousElementSibling; while (prev && (!prev.classList.contains('card') || prev.style.display === 'none')) prev = prev.previousElementSibling; if (prev) { side.insertBefore(c, prev); save(); } };
    h.prepend(cb); h.append(ub);
  }
}
// compact date for tight table cells: "Dec 3" this year, "Mar '25" otherwise
function shortDate(t) { const d = new Date(t), now = new Date(); const m = d.toLocaleString('en-US', { month: 'short' }); return d.getFullYear() === now.getFullYear() ? m + ' ' + d.getDate() : m + " '" + String(d.getFullYear()).slice(2); }
// the visitor's own name (their Chess.com username from My Games / Settings) — never a hard-coded name
function userName() { return (Store.S.chesscomUser || '').trim(); }
function paintUser() {
  const box = $('.side-user'); if (!box) return; const n = userName();
  box.style.display = n ? '' : 'none'; if (!n) return;
  $('.avatar', box).textContent = n.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?'; $('.nm', box).textContent = n;
}
// Safari has no scroll anchoring: if the page (or the row the board is pinned in) gets shorter while you
// are scrolled down, the view jumps. So while you step through moves, the active view never shrinks —
// including when the engine lines / explorer change size a moment later. Reset when you switch tabs.
function holdHeight() {
  const v = $('.view.on'); if (!v) return;
  const cur = parseFloat(v.style.minHeight) || 0; if (v.offsetHeight > cur) v.style.minHeight = v.offsetHeight + 'px';
}
const _holdRO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => holdHeight()) : null;
function watchHeight(el) { if (_holdRO && el) _holdRO.observe(el); }
function switchView(v) {
  paintUser();
  $$('.view').forEach(x => x.style.minHeight = '');
  if (v === Cur) { Views[v].onShow?.(); return; }
  Views[Cur].onHide?.();
  Cur = v;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  Views[v].onShow?.();
  clearTimeout(switchView._t); switchView._t = setTimeout(() => { try { Insights.tick(); } catch (e) { } }, 800); // Insights review resumes in the background
}
document.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  if ($('#modal').classList.contains('on')) { if (e.key === 'Escape') $('#modal').classList.remove('on'); return; }
  const map = { ArrowLeft: 'back', ArrowRight: 'fwd', ArrowUp: 'start', ArrowDown: 'end', Home: 'start', End: 'end' };
  if (map[e.key] && (Cur === 'rep' || Cur === 'ana' || Cur === 'drill')) { e.preventDefault(); Views[Cur].nav(map[e.key]); }
  if (e.key === 'f' && Views[Cur].board) Views[Cur].board.flip();
  if ((e.key === 'Delete' || e.key === 'Backspace') && Cur === 'ana') { e.preventDefault(); Ana.deleteMove(); }
});
window.addEventListener('pagehide', () => { if (Store._t) { clearTimeout(Store._t); Store.save(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && Store._t) { clearTimeout(Store._t); Store.save(); } if (document.hidden) ENG._live?.stop(); else Views[Cur].engine?.show?.(Views[Cur].engine.fen); });
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) switchView(b.dataset.v); };
$('#btn-settings').onclick = openSettings;
['pointerdown', 'keydown', 'touchend'].forEach(ev => window.addEventListener(ev, () => Sound.unlock(), { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden && Sound.ctx && Sound.ctx.state !== 'running') { try { Sound.ctx.resume(); } catch (e) { } } });
$('#btn-sound').onclick = () => { Store.S.sound = Store.S.sound === false; Store.save(); applyLook(); if (Store.S.sound) Sound.play('move'); };
$('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') $('#modal').classList.remove('on'); });

Store.load();
// ONE global game filter (sidebar): time period + time control for the whole app.
// Every view that shows your imported games reads filteredGames(); changing
// the filter just re-renders the view you're on.
// ⏳ tab clicks: show a loading bar the moment the button is pressed (before the page draws), so a slow page never looks frozen;
// also remembers when you last clicked, so the background review steps aside while you're moving around
// 🔍 Look in Analysis: open a practice position in Analyze with the best move as the main line and your move as a side line
async function lookCtx() {
  const P = Practice, D = Drill;
  if (P.mode === 'eg' && P.eg) { const E = P.eg; if (!D.active && E.prevFen) return { fen: E.prevFen, mine: E.lastUci, best: await P.egBest(E.prevFen) }; return { fen: P.fen, best: await P.egBest() }; }
  if (P.pz) { const w = P.lastWrong && P.lastWrong.fen === P.fen ? P.lastWrong.uci : null; return { fen: P.fen, mine: w, best: await P.bestNow() }; }
  if (D.nb && D.chain?.fen) { const e = D.nb, C = D.chain; return { fen: C.fen, mine: D.lookFen === C.fen ? D.nbWrong : null, best: C.need, color: e.color }; }
  if (D.nb) { const e = D.nb; return { fen: e.fen, mine: D.nbWrong, best: e.answers?.[0], color: e.color }; }
  return null;
}
async function lookInAnalysis() {
  const c = await lookCtx(); if (!c) return; const col = c.color || stm(c.fen);
  Ana.loadMoves(c.fen, c.best ? [c.best] : [], null, col);
  if (c.mine && c.mine !== c.best) addChild(Ana.tree, 'root', c.mine);
  Ana.nodeId = 'root'; Ana.lookBack = true; switchView('ana'); Ana.refresh?.();
  toast(c.mine && c.mine !== c.best ? 'Main line = best move · side line = your move' : 'Main line = best move');
}
setInterval(() => { const el = document.getElementById('dr-look'); if (!el) return; const on = Cur === 'drill' && !!(Practice.pz || (Practice.mode === 'eg' && Practice.eg) || Drill.nb); if ((el.style.display !== 'none') !== on) el.style.display = on ? '' : 'none'; }, 600);
document.addEventListener('click', e => { if (e.target.closest?.('#dr-lookb')) lookInAnalysis(); if (e.target.closest?.('#an-backdrill')) { Ana.lookBack = false; document.getElementById('an-backbar')?.remove(); switchView('drill'); } });
const UIBusy = { last: 0 };
document.addEventListener('pointerdown', e => {
  UIBusy.last = Date.now();
  const b = e.target.closest?.('button[data-v],button[data-gt],button[data-it],button[data-dt]'); if (!b || b.classList.contains('on')) return;
  document.body.classList.add('ui-busy'); b.classList.add('tab-load'); clearTimeout(UIBusy.t); UIBusy.t = setTimeout(() => { document.body.classList.remove('ui-busy'); $$('.tab-load').forEach(x => x.classList.remove('tab-load')); }, 4000);
}, true);
document.addEventListener('keydown', () => { UIBusy.last = Date.now(); }, true);
document.addEventListener('click', () => { if (!document.body.classList.contains('ui-busy')) return; requestAnimationFrame(() => setTimeout(() => { document.body.classList.remove('ui-busy'); $$('.tab-load').forEach(x => x.classList.remove('tab-load')); }, 0)); });
function applyGameFilter() { Drill._gd = null; switchView(Cur); }
{
  const gfTc = $('#gf-tc'), gfPer = $('#gf-per');
  if (gfTc && gfPer) {
    gfTc.value = Store.S.myTc; gfPer.value = Store.S.myPeriod;
    const onGf = () => { Store.S.myTc = gfTc.value; Store.S.myPeriod = gfPer.value; Store.save(); applyGameFilter(); };
    gfTc.onchange = onGf; gfPer.onchange = onGf;
  }
}
lichessCallback();
if (!Store.data.seeded) {
  if (!Store.data.files.length) FEATURED.forEach((F0, i) => Library.addFeatured(i, false));
  Store.data.seeded = true; Store.data.featSeen = FEATURED.length; Store.save();
}
syncFeatured();
// starters added before the built-in auto-notes existed get them once (only fills notes, never removes anything)
{ let ch = 0; for (const f of Store.data.files) { if (!f.libId || (f.libAutoV || 0) >= 2) continue; const Lb = LIBRARY.find(x => x.id === f.libId); if (!Lb?.auto) continue; applyLibAuto(f.tree, Lb); f.libAutoV = 2; ch++; } if (ch) Store.save(); }
engines();
paintUser(); Library.init(); Rep.init(); Drill.init(); Play.init(); Ana.init(); Games.init(); Scout.init();
// same side-panel behaviour on every board page: each card collapsible (▾) and movable (▲), remembered
for (const [id, key] of [['dr-side', 'drill'], ['pl-side', 'play']]) { const sd = document.getElementById(id); if (sd) { panelize(sd, key); watchHeight(sd); } }
applyLook();
Home.onShow();
// write the database right away when the tab is hidden or closed, so nothing waits on the timer
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && Store._bt) { clearTimeout(Store._bt); Store._bt = null; Store.saveBig(); } });
addEventListener('pagehide', () => { if (Store._bt) { clearTimeout(Store._bt); Store._bt = null; Store.saveBig(); } });
try { navigator.storage?.persist?.(); } catch (e) { }
Store.loadBig().then(() => Store.loadGames()).then(() => { setTimeout(() => GameMoves.warm(), 1500); if (!Store._idbHad && Store.data.games.length) Store.saveGames(); Store.save(); if (Cur === 'games') Games.render(); if (Cur === 'home') Home.onShow(); autoSync(); });
window.__OL = { nbWorthIt, openingLeaks, syncGames, renderCaps, forcedLoss, isEcoBook, RevPool, repMovesAt, FEATURED, Notebook, filteredGames, isBanned, BanCheck, Practice, PrepNb, harvestPrep, ownPuzzles, EG_LEVELS, drillStats, GameMoves, reviewForStats, ecoMap, ecoOf, Insights, insightStats, LIBRARY, OPENINGS, fmtScore, moverColor, fenKey, weekSummary, isEndgame, harvestEndgames, endgameList, Sound, shortDate, userName, openingGroup, sacrificeInfo, hangLoss, seeGain, quiescentSac, offeredSac, pvEndFen, gameStatus, evalCp, winPct, pieceAtFen, PIECE_VAL, materialNet, legalMoveCount, tryMove, classifyGame, ENG, terminalEval, importPgnIntoTree, newTree, mainEnd, Scout, drillLines, twinOf, addChild, pathTo, indexGames, START, fileSig, featuredTree, syncFeatured, moveStatus, restore: restoreBackup, Chess, Games, Drill, ENG, Engine, Coach, Library, Builder, AutoNotes, Home, Sound, Store, Rep, Drill, Play, Ana, Games, switchView }; // for debugging
