/* Aesthetic Anatomy: app logic.
   Reads window.AES (written by build_site.py into data.js) and renders the
   Schema / Exploration / Timeline / Index views, inspector and data grid. */

(() => {
"use strict";

const D = window.AES;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n => n.toLocaleString("en-US");

if (!D) { $("#status").textContent = "data.js missing: run python website/build_site.py"; throw new Error("no data"); }

const CL_COL = ["#1f77b4","#ff7f0e","#2ca02c","#d62728","#9467bd","#8c564b","#e377c2","#7f7f7f","#bcbd22","#17becf"];
const ERAS = ["pre-internet","Old Web","Web 2.0","Tumblr","TikTok","unknown"];
const ERA_COL = {"pre-internet":"#1f77b4","Old Web":"#ff7f0e","Web 2.0":"#2ca02c","Tumblr":"#d62728","TikTok":"#9467bd","unknown":"#b5aca3"};
const FAVS = ["Vaporwave","Frutiger Aero","Webcore","Weirdcore","Dreamcore","Seapunk"];

// ---------- data ----------
const N = D.nodes.map((a, i) => ({i, t:a[0], era:a[1], dec:a[2], pred:a[3], cl:a[4], mx:a[5], my:a[6], nl:a[7],
  motifs:a[8], colours:a[9], values:a[10], ov:a[11], pal:[0,6,12].map(k => "#" + a[12].slice(k, k + 6)), src:a[13],
  intro:(a[14] || "").length > 3 ? a[14] : "", img:a[15] || "", imgPage:a[16] || "", dsrc:a[17] || "", inet:!!a[18],
  x:0, y:0, fx:0, fy:0, tx:0, ty:0, lc:null}));
const byTitle = new Map(N.map(n => [n.t.toLowerCase(), n]));
const LINKS = D.links;
const linksOf = N.map(() => []);
for (const [a, b] of LINKS) { linksOf[a].push(b); linksOf[b].push(a); }
const nbOf = N.map(() => []);
for (const [a, b, r, d, l] of D.nbrs) nbOf[a].push({j:b, r, d, l});
const CLUS = new Map(D.clusters.map(c => [c.id, c]));
const clName = c => (CLUS.get(c) || {name:"Cluster " + c}).name;
const blobId = D.clusters.reduce((m, c) => c.size > m.size ? c : m, D.clusters[0]).id;
const decLabel = y => y == null ? "undated" : (y < 1900 ? String(y) : Math.floor(y / 10) * 10 + "s");
const favSet = new Set(FAVS.map(f => f.toLowerCase()));
const isFav = n => favSet.has(n.t.toLowerCase());

// ---------- state ----------
const HAS_WIKI = N.some(n => n.img || n.intro);
const S = {view:null, inetOnly:false, sel:-1, hover:-1, colorBy:"cluster", links:true, nbrs:true, cards:true,
  eras:new Set(ERAS), cls:new Set(D.clusters.map(c => c.id)), q:"", cam:{x:0, y:0, k:1},
  tab:"all", sort:{key:"t", dir:1}, page:0, rpp:50};
const shown = n => S.eras.has(n.era) && S.cls.has(n.cl) && (!S.inetOnly || n.inet);
const matchQ = n => S.q.length > 1 && n.t.toLowerCase().includes(S.q);

// ---------- layouts ----------
const SC = 30;
function mapLayout() { for (const n of N) { n.tx = n.mx * SC; n.ty = -n.my * SC; } }
const COLS = ["before 1900"]; for (let y = 1900; y <= 2020; y += 10) COLS.push(y + "s");
const colOf = y => y < 1900 ? 0 : Math.min(COLS.length - 1, 1 + Math.floor((y - 1900) / 10));
// each decade is a column of name cards; busy decades wrap into several sub-columns
const COLW = 160, ROWH = 24, RU = 18, RD = 8, DGAP = 50;
let TL = {up:0, down:0, x:[], w:[]};
function timelineLayout() {
  const up = COLS.map(() => []), down = COLS.map(() => []);
  for (const n of N) { if (n.dec != null) up[colOf(n.dec)].push(n); else down[colOf(n.pred ?? 1990)].push(n); }
  const order = (a, b) => a.cl - b.cl || a.t.localeCompare(b.t);
  const xs = [], ws = []; let x = 0, mu = 0, md = 0;
  COLS.forEach((_, c) => {
    const subs = Math.max(1, Math.ceil(up[c].length / RU), Math.ceil(down[c].length / RD));
    const ru = Math.ceil(up[c].length / subs), rd = Math.ceil(down[c].length / subs);
    up[c].sort(order).forEach((n, r) => { n.tx = x + Math.floor(r / ru) * COLW; n.ty = -((r % ru) + 1) * ROWH - 14; });
    down[c].sort(order).forEach((n, r) => { n.tx = x + Math.floor(r / rd) * COLW; n.ty = ((r % rd) + 1) * ROWH + 40; });
    mu = Math.max(mu, ru); md = Math.max(md, rd);
    xs.push(x); ws.push(subs * COLW); x += subs * COLW + DGAP;
  });
  TL = {up:mu, down:md, x:xs, w:ws, end:x};
}
const ERA_COLS = [["pre-internet", 0, 9], ["Old Web", 10, 10], ["Web 2.0", 11, 11], ["Tumblr", 12, 12], ["TikTok", 13, 13]];

// cluster hulls (map layout only)
function hull(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.slice().reverse()) { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
const HULLS = [];
for (const c of D.clusters) {
  const pts = N.filter(n => n.cl === c.id).map(n => [n.mx * SC, -n.my * SC]);
  if (pts.length < 3) continue;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const ds = pts.map(p => Math.hypot(p[0] - cx, p[1] - cy)).sort((a, b) => a - b);
  const med = ds[Math.floor(ds.length / 2)];
  const core = pts.filter(p => Math.hypot(p[0] - cx, p[1] - cy) <= med * 1.8);
  const h = hull(core).map(p => { const d = Math.hypot(p[0] - cx, p[1] - cy) || 1; return [p[0] + (p[0] - cx) / d * 22, p[1] + (p[1] - cy) / d * 22]; });
  const spread = med * 2 > 900;
  HULLS.push({id:c.id, pts:h, cx, cy, top:Math.min(...h.map(p => p[1])), blob:c.id === blobId || spread});
}

// ---------- canvas ----------
const cv = $("#cv"), ctx = cv.getContext("2d"), stage = $("#stage");
let W = 0, H = 0, DPR = 1, raf = 0, cardRects = [], labelRects = [];
const probe = document.createElement("i"); probe.style.display = "none"; document.body.appendChild(probe);
const css = v => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
let C = {};
function readColors() { C = {ink:css("--ink"), muted:css("--muted"), line:css("--line"), line2:css("--line2"), blue:css("--blue"), mint:css("--mint"), mintb:css("--mintb"), bg:css("--bg"), stage:css("--stage"), mag:css("--mag"), ok:css("--ok"), cat:css("--cat")}; }
function resize() { DPR = window.devicePixelRatio || 1; W = stage.clientWidth; H = stage.clientHeight; cv.width = W * DPR; cv.height = H * DPR; draw(); }
const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
const sx = x => (x - S.cam.x) * S.cam.k + W / 2, sy = y => (y - S.cam.y) * S.cam.k + H / 2;
const wx = px => (px - W / 2) / S.cam.k + S.cam.x, wy = py => (py - H / 2) / S.cam.k + S.cam.y;
const nodeCol = n => S.colorBy === "era" ? ERA_COL[n.era] : S.colorBy === "palette" ? n.pal[1] : CL_COL[n.cl % 10];
const alpha = (col, a) => {
  if (col[0] === "#") { const h = col.slice(1); return `rgba(${parseInt(h.slice(0,2),16)},${parseInt(h.slice(2,4),16)},${parseInt(h.slice(4,6),16)},${a})`; }
  const m = col.match(/[\d.]+/g) || [0, 0, 0]; return `rgba(${m[0]},${m[1]},${m[2]},${a})`;
};

function draw() {
  if (S.view !== "exploration" && S.view !== "timeline") return;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const k = S.cam.k, TLv = S.view === "timeline";
  // dotted grid, like a diagram editor
  ctx.fillStyle = C.line;
  const g = 40 * (k > 0.6 ? 1 : k > 0.25 ? 2 : 4) * k;
  const ox = ((W / 2 - S.cam.x * k) % g + g) % g, oy = ((H / 2 - S.cam.y * k) % g + g) % g;
  for (let x = ox; x < W; x += g) for (let y = oy; y < H; y += g) ctx.fillRect(x, y, 1.2, 1.2);

  if (TLv) drawBands();
  else drawHulls();

  const sel = S.sel >= 0 ? N[S.sel] : null;
  // edges
  ctx.lineWidth = 1;
  if (!TLv && S.links) {
    ctx.strokeStyle = alpha(C.muted, sel ? 0.08 : k > 0.6 ? 0.24 : 0.12);
    ctx.beginPath();
    for (const [a, b] of LINKS) { const A = N[a], B = N[b]; if (!shown(A) || !shown(B)) continue; ctx.moveTo(sx(A.x), sy(A.y)); ctx.lineTo(sx(B.x), sy(B.y)); }
    ctx.stroke();
  }
  if (!TLv && S.nbrs && !sel) {
    ctx.strokeStyle = alpha(C.mag, 0.45); ctx.setLineDash([4, 3]); ctx.beginPath();
    for (const n of N) { if (!shown(n)) continue; const f = nbOf[n.i][0]; if (!f || f.l) continue; const B = N[f.j]; if (!shown(B)) continue; ctx.moveTo(sx(n.x), sy(n.y)); ctx.lineTo(sx(B.x), sy(B.y)); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (sel) {
    ctx.lineWidth = 1.6; ctx.strokeStyle = alpha(C.blue, TLv ? 0.3 : 0.75); ctx.beginPath();
    for (const j of linksOf[sel.i]) { ctx.moveTo(sx(sel.x), sy(sel.y)); ctx.lineTo(sx(N[j].x), sy(N[j].y)); }
    ctx.stroke();
    for (const f of nbOf[sel.i]) {
      const B = N[f.j];
      ctx.strokeStyle = f.l ? C.ok : C.mag; ctx.lineWidth = 2.2; ctx.setLineDash(f.l ? [] : [5, 4]);
      ctx.beginPath(); ctx.moveTo(sx(sel.x), sy(sel.y)); ctx.lineTo(sx(B.x), sy(B.y)); ctx.stroke();
    }
    ctx.setLineDash([]);
    if (TLv && sel.pred != null) drawGapArrow(sel);
  }

  // dots
  const near = new Set();
  if (sel) { near.add(sel.i); for (const j of linksOf[sel.i]) near.add(j); for (const f of nbOf[sel.i]) near.add(f.j); }
  for (const n of N) {
    const X = sx(n.x), Y = sy(n.y);
    if (X < -20 || Y < -20 || X > W + 20 || Y > H + 20) continue;
    const on = shown(n), dim = sel && !near.has(n.i);
    ctx.globalAlpha = !on ? 0.08 : dim ? 0.3 : 1;
    ctx.fillStyle = nodeCol(n);
    ctx.beginPath(); ctx.arc(X, Y, n.i === S.sel ? 6 : 3.4, 0, 7); ctx.fill();
    if (TLv && n.dec == null) { ctx.strokeStyle = C.bg; ctx.lineWidth = 1.2; ctx.stroke(); }
    if (TLv && n.dsrc === "w") { ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.stroke(); }
    if (matchQ(n) && on) { ctx.strokeStyle = C.blue; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 8, 0, 7); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;

  // name cards, placed without overlaps (most-linked first)
  cardRects = []; labelRects = [];
  if (!TLv) drawHullLabels();
  if (S.cards) drawCards(near);
  if (!TLv) drawHullLabels(true);
  else drawAxis();
  $("#zl").textContent = Math.round(k * 100) + "%";
}

const BYLINKS = N.slice().sort((a, b) => b.nl - a.nl);
function drawCards(near) {
  const k = S.cam.k, TLv = S.view === "timeline";
  const CW = 136, CHh = 22;
  const occ = new Map(), cell = 64;
  const free = (x, y) => {
    for (let cx = Math.floor(x / cell); cx <= Math.floor((x + CW) / cell); cx++) for (let cy = Math.floor(y / cell); cy <= Math.floor((y + CHh) / cell); cy++) {
      for (const r of occ.get(cx + "," + cy) || []) if (x < r[0] + CW + 4 && x + CW + 4 > r[0] && y < r[1] + CHh + 3 && y + CHh + 3 > r[1]) return false;
    }
    return true;
  };
  for (const [x, y, w, h] of labelRects) for (let cx = Math.floor(x / cell); cx <= Math.floor((x + w) / cell); cx++) for (let cy = Math.floor(y / cell); cy <= Math.floor((y + h) / cell); cy++) { const key = cx + "," + cy; if (!occ.has(key)) occ.set(key, []); for (let xx = x; xx < x + w; xx += CW / 2) occ.get(key).push([xx - CW / 2, y]); }
  const take = (x, y) => { for (let cx = Math.floor(x / cell); cx <= Math.floor((x + CW) / cell); cx++) for (let cy = Math.floor(y / cell); cy <= Math.floor((y + CHh) / cell); cy++) { const key = cx + "," + cy; if (!occ.has(key)) occ.set(key, []); occ.get(key).push([x, y]); } };
  const prio = [];
  if (S.sel >= 0) prio.push(N[S.sel]);
  for (const i of near) if (i !== S.sel) prio.push(N[i]);
  for (const n of N) if (matchQ(n)) prio.push(n);
  for (const n of N) if (isFav(n)) prio.push(n);
  const seen = new Set();
  const minK = TLv ? 0.4 : 0.5;
  ctx.font = "12px Roboto, system-ui, sans-serif"; ctx.textBaseline = "middle";
  const list = prio.concat(k >= minK ? BYLINKS : []);
  for (const n of list) {
    if (seen.has(n.i) || !shown(n)) continue; seen.add(n.i);
    if (S.sel >= 0 && !near.has(n.i) && k < 1.4) continue;
    const X = sx(n.x) + 7, Y = sy(n.y) - CHh / 2;
    if (X > W || Y > H || X + CW < 0 || Y + CHh < 0) continue;
    if (!free(X, Y)) continue;
    take(X, Y);
    const isSel = n.i === S.sel;
    ctx.fillStyle = C.bg; ctx.strokeStyle = isSel ? C.blue : C.line2; ctx.lineWidth = isSel ? 2 : 1;
    if (TLv && n.dec == null) ctx.setLineDash([3, 2]);
    ctx.beginPath(); ctx.roundRect(X, Y, CW, CHh, 3); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    for (let c = 0; c < 3; c++) { ctx.fillStyle = n.pal[c]; ctx.fillRect(X + 3 + c * 6, Y + 3, 6, CHh - 6); }
    ctx.fillStyle = C.ink;
    if (!n.lc) { let s = n.t; while (ctx.measureText(s).width > CW - 32 && s.length > 3) s = s.slice(0, -2); n.lc = s === n.t ? s : s.trim() + "…"; }
    ctx.fillText(n.lc, X + 26, Y + CHh / 2 + 0.5);
    cardRects.push([X, Y, CW, CHh, n.i]);
  }
}

function drawHulls() {
  for (const h of HULLS) {
    if (h.blob || !S.cls.has(h.id)) continue;
    const col = CL_COL[h.id % 10];
    ctx.beginPath();
    h.pts.forEach((p, i) => i ? ctx.lineTo(sx(p[0]), sy(p[1])) : ctx.moveTo(sx(p[0]), sy(p[1])));
    ctx.closePath(); ctx.lineJoin = "round";
    ctx.fillStyle = alpha(col, 0.06); ctx.fill();
    ctx.strokeStyle = alpha(col, 0.55); ctx.lineWidth = 1; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
  }
}
function drawHullLabels(paint) {
  ctx.font = "500 11.5px Roboto, system-ui, sans-serif"; ctx.textBaseline = "middle";
  if (!paint) {
    const order = HULLS.filter(h => S.cls.has(h.id)).sort((a, b) => a.blob - b.blob || CLUS.get(b.id).size - CLUS.get(a.id).size);
    for (const h of order) {
      const label = `${clName(h.id)} · ${CLUS.get(h.id).size}`, w = ctx.measureText(label).width + 16;
      let X = sx(h.cx) - w / 2, Y = h.blob ? sy(h.cy) - 11 : sy(h.top) - 26;
      for (let t = 0; t < 8 && labelRects.some(r => X < r[0] + r[2] + 4 && X + w + 4 > r[0] && Y < r[1] + 26 && Y + 26 > r[1]); t++) Y += 26;
      if (labelRects.some(r => X < r[0] + r[2] + 4 && X + w + 4 > r[0] && Y < r[1] + 26 && Y + 26 > r[1])) continue;
      labelRects.push([X, Y, w, 22, h.id, label, h.blob]);
    }
    return;
  }
  for (const [X, Y, w, , id, label, blob] of labelRects) {
    const h = {id, blob};
    if (X > W || X + w < 0 || Y > H || Y < -22) continue;
    ctx.globalAlpha = blob ? 0.85 : 1;
    ctx.fillStyle = C.mint; ctx.strokeStyle = C.mintb; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(X, Y, w, 22, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = CL_COL[h.id % 10]; ctx.fillRect(X, Y, 4, 22);
    ctx.fillStyle = C.ink; ctx.fillText(label, X + 10, Y + 11.5);
    ctx.globalAlpha = 1;
  }
}

function drawBands() {
  const top = -(TL.up + 1) * ROWH - 60, bot = (TL.down + 1) * ROWH + 70;
  ERA_COLS.forEach(([era, a, b], i) => {
    const x0 = sx(TL.x[a] - 16), x1 = sx(TL.x[b] + TL.w[b] - 18);
    ctx.fillStyle = alpha(ERA_COL[era], i % 2 ? 0.07 : 0.035);
    ctx.fillRect(x0, sy(top), x1 - x0, sy(bot) - sy(top));
    // sticky era label at the top of the stage
    ctx.font = "500 12px Roboto, system-ui, sans-serif"; ctx.textBaseline = "middle";
    const lab = era === "pre-internet" ? "pre-internet (before 1990)" : era;
    const w = ctx.measureText(lab).width + 16, cx = Math.max(x0 + 4, Math.min((x0 + x1) / 2 - w / 2, x1 - w - 4));
    if (x1 - x0 < w + 4) return;
    ctx.fillStyle = C.cat; ctx.beginPath(); ctx.roundRect(cx, 8, w, 22, 3); ctx.fill();
    ctx.fillStyle = C.ink; ctx.fillText(lab, cx + 8, 19.5);
  });
}
function drawAxis() {
  const Y = sy(0);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(sx(-40), Y); ctx.lineTo(sx(TL.end), Y); ctx.stroke();
  ctx.font = "500 12px Roboto, system-ui, sans-serif"; ctx.textBaseline = "middle"; ctx.textAlign = "left";
  COLS.forEach((lab, c) => {
    const X = sx(TL.x[c]);
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(X, Y, 3, 0, 7); ctx.fill();
    ctx.fillText(lab, X + 8, Y + 14);
  });
  if (S.cam.k > 0.35) {
    ctx.font = "11.5px Roboto, system-ui, sans-serif"; ctx.fillStyle = C.muted;
    ctx.fillText("↑ dated by the wiki / Zenodo", sx(-10), Y - 14);
    ctx.fillText("↓ no date: placed at the decade the model says it sounds like", sx(-10), Y + 32);
  }
}
function drawGapArrow(n) {
  const c = colOf(n.pred), x0 = sx(n.x), y0 = sy(n.y), x1 = sx(TL.x[c] + Math.min(TL.w[c], COLW) / 2), y1 = sy(0);
  ctx.strokeStyle = C.mag; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - 60, x1, y1); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = C.mag; ctx.beginPath(); ctx.arc(x1, y1, 5, 0, 7); ctx.fill();
  ctx.font = "500 12px Roboto, system-ui, sans-serif";
  const lab = `sounds like ${n.pred}`; const w = ctx.measureText(lab).width + 12;
  ctx.fillStyle = C.bg; ctx.strokeStyle = C.mag; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x1 - w / 2, y1 - 30, w, 20, 3); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.mag; ctx.textAlign = "center"; ctx.fillText(lab, x1, y1 - 19.5); ctx.textAlign = "left";
}

// ---------- camera ----------
let anim = null;
function animate(toCam, layoutChange) {
  const from = {...S.cam}, t0 = performance.now(), dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650;
  if (layoutChange) for (const n of N) { n.fx = n.x; n.fy = n.y; }
  cancelAnimationFrame(anim);
  const step = now => {
    const p = dur ? Math.min(1, (now - t0) / dur) : 1, e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
    if (toCam) { S.cam.x = from.x + (toCam.x - from.x) * e; S.cam.y = from.y + (toCam.y - from.y) * e; S.cam.k = Math.exp(Math.log(from.k) + (Math.log(toCam.k) - Math.log(from.k)) * e); }
    if (layoutChange) for (const n of N) { n.x = n.fx + (n.tx - n.fx) * e; n.y = n.fy + (n.ty - n.fy) * e; }
    draw();
    if (p < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}
function fitCam(nodes, useTarget = true) {
  const xs = nodes.map(n => useTarget ? n.tx : n.x), ys = nodes.map(n => useTarget ? n.ty : n.y);
  if (!xs.length) return {...S.cam};
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (S.view === "timeline") { x1 += COLW; y0 -= 50; y1 += 40; }
  const pad = 60, k = Math.min(3, Math.max(0.05, Math.min((W - pad) / Math.max(1, x1 - x0), (H - pad) / Math.max(1, y1 - y0))));
  return {x:(x0 + x1) / 2, y:(y0 + y1) / 2, k};
}
function fit() { if (S.view === "exploration" || S.view === "timeline") animate(fitCam(N.filter(shown))); }
function zoomAt(f, px = W / 2, py = H / 2) {
  const k = Math.min(6, Math.max(0.04, S.cam.k * f)), X = wx(px), Y = wy(py);
  S.cam.k = k; S.cam.x = X - (px - W / 2) / k; S.cam.y = Y - (py - H / 2) / k; redraw();
}
function focus(n) {
  if (S.view !== "exploration" && S.view !== "timeline") return;
  animate({x:n.tx, y:n.ty, k:Math.max(S.cam.k, 1.1)});
}

// ---------- pointer ----------
const ptrs = new Map(); let drag = null, pinch = null;
function hit(px, py) {
  for (let i = cardRects.length - 1; i >= 0; i--) { const [x, y, w, h, id] = cardRects[i]; if (px >= x && px <= x + w && py >= y && py <= y + h) return id; }
  let best = -1, bd = 10;
  for (const n of N) { if (!shown(n)) continue; const d = Math.hypot(sx(n.x) - px, sy(n.y) - py); if (d < bd) { bd = d; best = n.i; } }
  return best;
}
cv.addEventListener("pointerdown", e => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = {d:Math.hypot(a[0] - b[0], a[1] - b[1]), k:S.cam.k}; drag = null; }
  else drag = {x:e.offsetX, y:e.offsetY, cx:S.cam.x, cy:S.cam.y, moved:false};
});
cv.addEventListener("pointermove", e => {
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (pinch && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    zoomAt(pinch.k * d / pinch.d / S.cam.k, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); return;
  }
  if (drag) {
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; cv.classList.add("drag"); }
    if (drag.moved) { S.cam.x = drag.cx - dx / S.cam.k; S.cam.y = drag.cy - dy / S.cam.k; redraw(); }
    return;
  }
  const h = hit(e.offsetX, e.offsetY);
  if (h !== S.hover) { S.hover = h; cv.style.cursor = h >= 0 ? "pointer" : ""; }
  const tip = $("#tip");
  if (h >= 0) {
    const n = N[h];
    tip.innerHTML = `<b>${esc(n.t)}</b>${esc(n.era)} · ${esc(decLabel(n.dec))}<br>${esc(clName(n.cl))} · ${n.nl} wiki links`;
    tip.style.display = "block";
    tip.style.left = Math.min(e.offsetX + 14, W - 250) + "px"; tip.style.top = Math.min(e.offsetY + 14, H - 70) + "px";
  } else tip.style.display = "none";
});
const up = e => {
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
  if (drag && !drag.moved && e.type === "pointerup") { const h = hit(e.offsetX, e.offsetY); select(h, false); }
  drag = null; cv.classList.remove("drag");
};
cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
cv.addEventListener("pointerleave", () => { $("#tip").style.display = "none"; });
cv.addEventListener("wheel", e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.offsetX, e.offsetY); }, {passive:false});
cv.addEventListener("dblclick", e => { const h = hit(e.offsetX, e.offsetY); if (h >= 0) focus(N[h]); else zoomAt(1.6, e.offsetX, e.offsetY); });

// ---------- selection + panels ----------
function select(i, center = true) {
  S.sel = i;
  if (i >= 0 && center) focus(N[i]);
  renderDetails(); renderTable(); redraw();
  if (i >= 0) { $("#sDetails").open = true; if (S.tab === "conn") renderTable(); }
}
function sw(n) { return `<span class="sw">${n.pal.map(c => `<i style="background:${c}"></i>`).join("")}</span>`; }
function renderDetails() {
  const el = $("#details");
  if (S.sel < 0) {
    el.innerHTML = `<p class="empty">Click an aesthetic on the map, in the table, or in the index to inspect it. Or start with one of these:</p><div class="favs">${FAVS.map(f => byTitle.get(f.toLowerCase())).filter(Boolean).map(n => `<button class="chip" data-go="${n.i}">${sw(n)}${esc(n.t)}</button>`).join("")}</div>`;
    return;
  }
  const n = N[S.sel];
  const real = n.src !== "g";
  let gapHtml = "";
  if (n.pred != null) {
    if (n.dec != null && n.dec >= 1900) {
      const g = n.pred - n.dec;
      gapHtml = `<div class="gap">${n.dsrc === "w" ? "Decade found on the live wiki" : "Dated"} <b>${esc(decLabel(n.dec))}</b> · sounds like <b>${n.pred}</b><br>${n.dsrc === "w" ? "The model guessed this before the date was known. " : ""}${Math.abs(g) < 6 ? "The model reads it about right." : g < 0 ? `Described like something ${-g} years older: retro / revival vocabulary.` : `Described like something ${g} years newer: the old style through today's words.`}</div>`;
    } else if (n.dec == null) gapHtml = `<div class="gap">No date on the wiki · sounds like <b>${n.pred}</b><br>The neural network's guess from the description (about ±21 years).</div>`;
  }
  const kv = [["Motifs", n.motifs], ["Colors", n.colours], ["Values", n.values]].filter(r => r[1]);
  const links = linksOf[n.i].map(j => N[j]).sort((a, b) => a.t.localeCompare(b.t));
  el.innerHTML = `<div class="entity">
    <div class="hd"><small>AESTHETIC · #${n.i + 1}</small><h2>${esc(n.t)}</h2></div>
    <div class="chips"><span class="chip"><span class="dot" style="background:${ERA_COL[n.era]}"></span>${esc(n.era)}</span><span class="chip">${esc(decLabel(n.dec))}</span><button class="chip" data-cl="${n.cl}"><span class="dot" style="background:${CL_COL[n.cl % 10]}"></span>${esc(clName(n.cl))}</button></div>
    <div class="pal">${n.pal.map(c => `<div style="background:${c};color:${lum(c) > 0.55 ? "#222" : "#fff"}">${c}</div>`).join("")}</div>
    ${n.img ? `<figure class="shot"><img src="${esc(n.img)}" alt="Main image of ${esc(n.t)} on the Aesthetics Wiki" loading="lazy" referrerpolicy="no-referrer"><figcaption>Image: <a href="${esc(n.imgPage || n.img)}">Aesthetics Wiki</a> (uploader's file page)</figcaption></figure>` : ""}
    <div class="palnote">${n.src === "r" ? "Palette from the wiki's color tags (first 3, dark → light)." : n.src === "w" ? "Palette from the live wiki's colors / color categories (notebook 03.1)." : "No full color list on the wiki: palette generated by the model from the description."}</div>
    ${gapHtml}
    ${n.intro ? `<p class="ov">${esc(n.intro)} <a href="https://aesthetics.fandom.com/wiki/${encodeURIComponent(n.t.replace(/ /g, "_"))}" class="src">wiki ↗</a></p>` : n.ov ? `<p class="ov">${esc(n.ov)}</p>` : ""}
    <dl class="kv">${kv.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join("")}</dl>
    <a class="wiki" href="https://aesthetics.fandom.com/wiki/${encodeURIComponent(n.t.replace(/ /g, "_"))}">Open on the Aesthetics Wiki ↗</a>
  </div>
  <div class="conn"><h4>Closest by description (model)</h4><ol>${nbOf[n.i].map(f => `<li><button data-go="${f.j}">${sw(N[f.j])}<span class="nm">${esc(N[f.j].t)}</span><span class="tag ${f.l ? "both" : "new"}">${f.l ? "also wiki-linked" : "only the model"}</span></button></li>`).join("")}</ol>
  <h4>Wiki links (${links.length})</h4><ol>${links.slice(0, 40).map(m => `<li><button data-go="${m.i}">${sw(m)}<span class="nm">${esc(m.t)}</span></button></li>`).join("")}${links.length > 40 ? `<li class="empty">+ ${links.length - 40} more in the Connections table</li>` : ""}</ol></div>`;
}
const lum = h => { const c = parseInt(h.slice(1), 16); return (0.299 * (c >> 16) + 0.587 * (c >> 8 & 255) + 0.114 * (c & 255)) / 255; };
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]");
  if (g) { const i = +g.dataset.go; if (S.view === "index" || S.view === "schema") setView("exploration", i); else select(i); return; }
  const c = e.target.closest("[data-cl]");
  if (c) showCluster(+c.dataset.cl);
});
function showCluster(id) {
  if (!S.cls.has(id)) { S.cls.add(id); renderFilters(); }
  if (S.view !== "exploration") { location.hash = "exploration"; }
  setTimeout(() => animate(fitCam(N.filter(n => n.cl === id))), S.view === "exploration" ? 0 : 700);
}

// filters
function renderFilters() {
  const ec = {}, cc = {};
  for (const n of N) { ec[n.era] = (ec[n.era] || 0) + 1; cc[n.cl] = (cc[n.cl] || 0) + 1; }
  $("#filters").innerHTML = `<div class="sub">Era</div><div class="checks">${ERAS.map(e => `<label><input type="checkbox" data-era="${e}" ${S.eras.has(e) ? "checked" : ""}><span class="dot" style="background:${ERA_COL[e]}"></span>${esc(e)}<small>${ec[e] || 0}</small></label>`).join("")}</div>
  <div class="minor"><button data-all="eras">all</button><button data-none="eras">none</button></div>
  <div class="sub">Cluster</div><div class="checks">${D.clusters.map(c => `<label><input type="checkbox" data-c="${c.id}" ${S.cls.has(c.id) ? "checked" : ""}><span class="dot" style="background:${CL_COL[c.id % 10]}"></span>${esc(c.name)}<small>${cc[c.id] || 0}</small></label>`).join("")}</div>
  <div class="minor"><button data-all="cls">all</button><button data-none="cls">none</button></div>
  ${N.some(n => n.inet) ? `<div class="sub">Wiki category</div><div class="checks"><label><input type="checkbox" data-inet="1" ${S.inetOnly ? "checked" : ""}>Only "Internet Aesthetics"<small>${N.filter(n => n.inet).length}</small></label></div>` : ""}`;
}
$("#filters").addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.era) t.checked ? S.eras.add(t.dataset.era) : S.eras.delete(t.dataset.era);
  if (t.dataset.c) t.checked ? S.cls.add(+t.dataset.c) : S.cls.delete(+t.dataset.c);
  if (t.dataset.inet) S.inetOnly = t.checked;
  S.page = 0; refresh();
});
$("#filters").addEventListener("click", e => {
  const a = e.target.dataset.all, z = e.target.dataset.none;
  if (a === "eras") ERAS.forEach(x => S.eras.add(x)); if (z === "eras") S.eras.clear();
  if (a === "cls") D.clusters.forEach(c => S.cls.add(c.id)); if (z === "cls") S.cls.clear();
  if (a || z) { renderFilters(); S.page = 0; refresh(); }
});
// style
function renderStyle() {
  const seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-${k}="${v}" aria-pressed="${S[k] === v}">${l}</button>`).join("")}</div>`;
  $("#style").innerHTML = `<div class="sub">Color dots by</div>${seg("colorBy", [["cluster", "Cluster"], ["era", "Era"], ["palette", "Palette"]])}
  <div class="checks"><label><input type="checkbox" data-opt="links" ${S.links ? "checked" : ""}>Wiki links (made by editors)</label><label><input type="checkbox" data-opt="nbrs" ${S.nbrs ? "checked" : ""}>Closest pairs the wiki never linked</label><label><input type="checkbox" data-opt="cards" ${S.cards ? "checked" : ""}>Name cards</label></div>`;
}
$("#style").addEventListener("click", e => { const b = e.target.closest("[data-color-by]"); if (b) { S.colorBy = b.dataset.colorBy; renderStyle(); renderLegend(); redraw(); } });
$("#style").addEventListener("change", e => { const o = e.target.dataset.opt; if (o) { S[o] = e.target.checked; syncToggles(); redraw(); } });
function syncToggles() { $("#tLinks").setAttribute("aria-pressed", S.links); $("#tNbrs").setAttribute("aria-pressed", S.nbrs); $("#tCards").setAttribute("aria-pressed", S.cards); renderStyle(); renderLegend(); }
[["#tLinks", "links"], ["#tNbrs", "nbrs"], ["#tCards", "cards"]].forEach(([id, k]) => $(id).onclick = () => { S[k] = !S[k]; syncToggles(); redraw(); });

function renderLegend() {
  let rows = S.colorBy === "era" ? ERAS.map(e => `<span><i class="dot" style="background:${ERA_COL[e]}"></i>${esc(e)}</span>`)
    : S.colorBy === "palette" ? [`<span><i class="dot" style="background:linear-gradient(90deg,#d62728,#2ca02c,#1f77b4)"></i>middle color of each palette</span>`]
    : D.clusters.map(c => `<span><i class="dot" style="background:${CL_COL[c.id % 10]}"></i>${esc(c.name)}</span>`);
  if (S.view === "exploration") {
    if (S.links) rows.push(`<span><i class="ln" style="border-color:#9aa2ad"></i>wiki link</span>`);
    if (S.nbrs) rows.push(`<span><i class="ln" style="border-color:var(--mag);border-top-style:dashed"></i>model only</span>`);
  }
  if (S.view === "timeline") rows.push(`<span><i class="ln" style="border-color:var(--mag);border-top-style:dashed"></i>sounds-like arrow</span>`);
  $("#legRows").innerHTML = rows.join("");
}

function renderAnalysis() {
  const st = D.stats, row = (lab, v, max, txt, base) => `<div class="bar ${base ? "base" : ""}"><span>${lab}</span><div><i style="width:${Math.max(2, Math.min(100, v / max * 100))}%"></i></div><span>${txt}</span></div>`;
  const vis = N.filter(shown);
  $("#analysis").innerHTML = `<div class="sub">In view now</div><p style="margin:0 0 12px;font-size:13px"><b>${fmt(vis.length)}</b> of ${fmt(N.length)} aesthetics · ${fmt(vis.filter(n => n.dec == null).length)} undated · ${fmt(vis.filter(n => n.src === "g").length)} with generated palettes</p>
  <div class="stat"><p>Does the map put wiki-linked aesthetics together?</p>${row("model", st.map.model, 0.3, st.map.model.toFixed(3))}${row("random", st.map.base, 0.3, st.map.base.toFixed(2), 1)}</div>
  <div class="stat"><p>Can the words guess the era? (5 eras)</p>${row("model", st.era.model, 1, Math.round(st.era.model * 100) + "%")}${row("guessing", st.era.base, 1, Math.round(st.era.base * 100) + "%", 1)}</div>
  <div class="stat"><p>Decade guess, years off (lower is better)</p>${row("model", st.decade.model, 30, st.decade.model + " y")}${row("average", st.decade.base, 30, st.decade.base + " y", 1)}</div>
  <div class="stat"><p>Palette guess without color words (lower is better)</p>${row("model", st.palette.model, 80, String(st.palette.model))}${row("average", st.palette.base, 80, String(st.palette.base), 1)}</div>
  ${N.some(n => n.dsrc === "w") ? `<p style="font-size:12.5px;margin:0 0 8px">${fmt(N.filter(n => n.dsrc === "w").length)} decades and ${fmt(N.filter(n => n.src === "w").length)} palettes were filled from the live wiki (notebook 03.1).</p>` : ""}
  <p class="empty">Full numbers and methods are in the project report (04_report).</p>`;
}

// ---------- table ----------
const COLS_ALL = [["t", "Aesthetic"], ["era", "Era"], ["dec", "Decade", 1], ["pred", "Sounds like", 1], ["cl", "Cluster"], ["nl", "Wiki links", 1], ["pal", "Palette"]];
function rowsAll() {
  let r = N.filter(n => shown(n) && (S.q.length < 2 || n.t.toLowerCase().includes(S.q)));
  const {key, dir} = S.sort;
  const v = n => key === "cl" ? clName(n.cl) : n[key];
  r.sort((a, b) => { const x = v(a), y = v(b); if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * dir; });
  return r;
}
function renderTable() {
  const thead = $("#tbl thead"), tbody = $("#tbl tbody");
  let head = "", body = "", total = 0, note = "";
  if (S.tab === "all") {
    const r = rowsAll(); total = r.length;
    const p = r.slice(S.page * S.rpp, S.page * S.rpp + S.rpp);
    head = "<tr>" + COLS_ALL.map(([k, l, num]) => `<th class="${num ? "num" : ""}" data-sort="${k}">${l}${S.sort.key === k ? (S.sort.dir > 0 ? " ↑" : " ↓") : ""}</th>`).join("") + "</tr>";
    body = p.map(n => `<tr data-go="${n.i}" class="${n.i === S.sel ? "sel" : ""}"><td>${esc(n.t)}</td><td>${esc(n.era)}</td><td class="num mono">${esc(decLabel(n.dec))}</td><td class="num mono">${n.pred ?? ""}</td><td>${esc(clName(n.cl))}</td><td class="num mono">${n.nl}</td><td>${sw(n)}</td></tr>`).join("");
    note = S.q.length > 1 ? `matching "${esc(S.q)}"` : (total < N.length ? "filtered" : "");
  } else if (S.tab === "conn") {
    head = `<tr><th>Aesthetic</th><th>Relation</th><th class="num">Distance</th><th>Era</th><th>Cluster</th></tr>`;
    if (S.sel < 0) { body = `<tr><td colspan="5" class="empty">Select an aesthetic to list its connections.</td></tr>`; }
    else {
      const n = N[S.sel], m = new Map();
      for (const j of linksOf[n.i]) m.set(j, {rel:"wiki link", d:null});
      for (const f of nbOf[n.i]) m.set(f.j, {rel:f.l ? `wiki link + model #${f.r}` : `model #${f.r} only`, d:f.d});
      const r = [...m.entries()].sort((a, b) => (a[1].d ?? 9) - (b[1].d ?? 9)); total = r.length;
      body = r.slice(S.page * S.rpp, S.page * S.rpp + S.rpp).map(([j, o]) => `<tr data-go="${j}"><td>${esc(N[j].t)}</td><td>${o.rel}</td><td class="num mono">${o.d ?? ""}</td><td>${esc(N[j].era)}</td><td>${esc(clName(N[j].cl))}</td></tr>`).join("");
      note = `for ${esc(n.t)}`;
    }
  } else {
    head = `<tr><th class="num">#</th><th>Cluster</th><th class="num">Size</th><th>Top words</th></tr>`;
    body = D.clusters.map(c => `<tr data-cl="${c.id}"><td class="num mono">${c.id}</td><td><span class="dot" style="display:inline-block;background:${CL_COL[c.id % 10]};margin-right:6px"></span>${esc(c.name)}</td><td class="num mono">${c.size}</td><td>${esc(c.words.join(", "))}</td></tr>`).join("");
    total = D.clusters.length; note = "click a cluster to zoom to it";
  }
  thead.innerHTML = head; tbody.innerHTML = body;
  $("#tnote").innerHTML = note;
  const a = total ? S.page * S.rpp + 1 : 0, b = Math.min(total, S.page * S.rpp + S.rpp);
  $("#prange").textContent = `${a}–${b} of ${fmt(total)}`;
  $("#pPrev").disabled = S.page === 0; $("#pNext").disabled = b >= total;
}
$("#tbl thead").addEventListener("click", e => { const k = e.target.closest("[data-sort]")?.dataset.sort; if (!k || k === "pal") return; S.sort = {key:k, dir:S.sort.key === k ? -S.sort.dir : 1}; S.page = 0; renderTable(); });
document.querySelectorAll(".ttabs [data-t]").forEach(b => b.onclick = () => { S.tab = b.dataset.t; S.page = 0; document.querySelectorAll(".ttabs [data-t]").forEach(x => x.setAttribute("aria-selected", x === b)); renderTable(); });
$("#rpp").onchange = e => { S.rpp = +e.target.value; S.page = 0; renderTable(); };
$("#pPrev").onclick = () => { S.page--; renderTable(); };
$("#pNext").onclick = () => { S.page++; renderTable(); };

// ---------- search ----------
const q = $("#q"), drop = $("#drop");
let dropSel = 0;
function renderDrop() {
  if (S.q.length < 1) { drop.hidden = true; return; }
  const m = N.filter(n => n.t.toLowerCase().includes(S.q)).sort((a, b) => a.t.toLowerCase().indexOf(S.q) - b.t.toLowerCase().indexOf(S.q) || b.nl - a.nl).slice(0, 8);
  if (!m.length) { drop.innerHTML = `<div class="empty" style="padding:10px">No aesthetic called that.</div>`; drop.hidden = false; return; }
  drop.innerHTML = m.map((n, k) => `<button data-pick="${n.i}" class="${k === dropSel ? "on" : ""}">${sw(n)}${esc(n.t)}<small style="margin-left:auto;color:var(--muted)">${esc(n.era)}</small></button>`).join("");
  drop.hidden = false;
}
function pick(i) { drop.hidden = true; if (S.view === "index" || S.view === "schema") setView("exploration", i); else select(i); }
q.addEventListener("input", () => { S.q = q.value.trim().toLowerCase(); dropSel = 0; S.page = 0; renderDrop(); refresh(); });
q.addEventListener("keydown", e => {
  const b = [...drop.querySelectorAll("[data-pick]")];
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); dropSel = (dropSel + (e.key === "ArrowDown" ? 1 : -1) + b.length) % Math.max(1, b.length); renderDrop(); }
  if (e.key === "Enter" && b[dropSel]) pick(+b[dropSel].dataset.pick);
  if (e.key === "Escape") { drop.hidden = true; }
});
drop.addEventListener("click", e => { const b = e.target.closest("[data-pick]"); if (b) pick(+b.dataset.pick); });
document.addEventListener("pointerdown", e => { if (!e.target.closest(".search")) drop.hidden = true; });

// ---------- index view ----------
function renderIndex() {
  const groups = new Map();
  for (const n of N.filter(n => shown(n) && (S.q.length < 1 || n.t.toLowerCase().includes(S.q))).sort((a, b) => a.t.localeCompare(b.t))) {
    const L = /[a-z]/i.test(n.t[0]) ? n.t[0].toUpperCase() : "#";
    if (!groups.has(L)) groups.set(L, []); groups.get(L).push(n);
  }
  const letters = [...groups.keys()];
  $("#vIndex").innerHTML = (letters.length ? `<div class="favs" style="margin:0 0 4px">${letters.map(L => `<button class="chip" data-jump="${L}">${L}</button>`).join("")}</div>` : `<p class="empty">Nothing matches the search and filters.</p>`) +
    letters.map(L => `<h3 id="L-${L === "#" ? "num" : L}">${L}</h3><div class="grid">${groups.get(L).map(n => `<button class="card" data-go="${n.i}">${n.img ? `<img src="${esc(n.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}${sw(n)}<span><b>${esc(n.t)}</b><small>${esc(n.era)} · ${esc(decLabel(n.dec))}</small></span></button>`).join("")}</div>`).join("");
}
$("#vIndex").addEventListener("click", e => { const j = e.target.closest("[data-jump]"); if (j) { const L = j.dataset.jump; $("#L-" + (L === "#" ? "num" : L)).scrollIntoView({block:"start", behavior:"smooth"}); } });

// ---------- schema view ----------
function renderSchema() {
  const cross = new Map();
  for (const [a, b] of LINKS) { const x = N[a].cl, y = N[b].cl; if (x === y) continue; const key = Math.min(x, y) + "-" + Math.max(x, y); cross.set(key, (cross.get(key) || 0) + 1); }
  const inside = new Map(); for (const [a, b] of LINKS) if (N[a].cl === N[b].cl) inside.set(N[a].cl, (inside.get(N[a].cl) || 0) + 1);
  const BW = 210, BH = 196, VW = 1240, VH = 760;
  const cs = D.clusters.map(c => { const h = HULLS.find(h => h.id === c.id) || {cx:0, cy:0}; return {c, x:h.cx, y:h.cy}; });
  const xs = cs.map(o => o.x), ys = cs.map(o => o.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  cs.forEach(o => { o.x = 20 + (o.x - x0) / Math.max(1, x1 - x0) * (VW - BW - 40); o.y = 40 + (o.y - y0) / Math.max(1, y1 - y0) * (VH - BH - 60); });
  for (let it = 0; it < 200; it++) for (const a of cs) for (const b of cs) {
    if (a === b) continue;
    const dx = (b.x - a.x), dy = (b.y - a.y), ox = BW + 30 - Math.abs(dx), oy = BH + 30 - Math.abs(dy);
    if (ox > 0 && oy > 0) { if (ox < oy) { const s = Math.sign(dx || 1) * ox / 2; a.x -= s; b.x += s; } else { const s = Math.sign(dy || 1) * oy / 2; a.y -= s; b.y += s; } }
    a.x = Math.max(10, Math.min(VW - BW - 10, a.x)); a.y = Math.max(30, Math.min(VH - BH - 10, a.y));
  }
  const pos = new Map(cs.map(o => [o.c.id, o]));
  const edges = [...cross.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  const maxE = edges.length ? edges[0][1] : 1;
  const eras = id => { const m = {}; let t = 0; for (const n of N) if (n.cl === id && n.era !== "unknown") { m[n.era] = (m[n.era] || 0) + 1; t++; } return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([e, v]) => `${e} ${Math.round(v / t * 100)}%`).join(" · ") || "no dates"; };
  const ex = id => N.filter(n => n.cl === id).sort((a, b) => b.nl - a.nl).slice(0, 3).map(n => n.t).join(", ");
  const trunc = (s, m) => s.length > m ? s.slice(0, m - 1) + "…" : s;
  let svg = `<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Schema: the 10 clusters and how many wiki links run between them"><defs><marker id="ar" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6"><circle cx="4" cy="4" r="3" fill="${C.muted}"/></marker></defs>`;
  svg += `<text x="12" y="20" font-size="13" fill="${C.muted}">Each box is a cluster the model found. Lines = wiki links between clusters (top 14). Click a box to open it on the map.</text>`;
  for (const [key, v] of edges) {
    const [a, b] = key.split("-").map(Number), A = pos.get(a), B = pos.get(b);
    const ax = A.x + BW / 2, ay = A.y + BH / 2, bx = B.x + BW / 2, by = B.y + BH / 2;
    svg += `<path d="M${ax},${ay} L${bx},${by}" stroke="${C.line2}" stroke-width="${1 + v / maxE * 6}" fill="none" marker-start="url(#ar)" marker-end="url(#ar)"/>`;
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    svg += `<g><rect x="${mx - 24}" y="${my - 10}" width="48" height="20" rx="10" fill="${C.bg}" stroke="${C.line2}"/><text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="11" fill="${C.ink}" font-family="Roboto Mono, monospace">${v}</text></g>`;
  }
  for (const o of cs) {
    const c = o.c, col = CL_COL[c.id % 10];
    const rows = [["size", `${c.size} aesthetics`], ["words", c.words.slice(0, 3).join(", ")], ["", c.words.slice(3, 6).join(", ")], ["eras", eras(c.id)], ["links in", `${inside.get(c.id) || 0} wiki links inside`], ["e.g.", ex(c.id)]];
    svg += `<g class="box" data-cl="${c.id}" transform="translate(${o.x},${o.y})"><rect class="frame" width="${BW}" height="${BH}" rx="4" fill="${C.bg}" stroke="${C.mintb}"/>
      <rect width="${BW}" height="44" rx="4" fill="${C.mint}"/><rect y="40" width="${BW}" height="4" fill="${C.mint}"/><rect width="5" height="44" fill="${col}"/>
      <text x="14" y="17" font-size="10.5" fill="${C.muted}">CLUSTER ${c.id}</text><text x="14" y="35" font-size="14" font-weight="500" fill="${C.ink}">${esc(trunc(c.name, 26))}</text>
      ${rows.map((r, k) => `<line x1="0" x2="${BW}" y1="${48 + k * 24}" y2="${48 + k * 24}" stroke="${C.line}"/><text x="12" y="${64 + k * 24}" font-size="11" fill="${C.muted}">${esc(r[0])}</text><text x="70" y="${64 + k * 24}" font-size="11.5" fill="${C.ink}">${esc(trunc(r[1], 22))}</text>`).join("")}</g>`;
  }
  svg += `</svg>`;
  $("#vSchema").innerHTML = svg;
}

// ---------- views ----------
function setView(v, selectAfter) {
  if (location.hash !== "#" + v) { history.replaceState(null, "", "#" + v); }
  applyView(v, selectAfter);
}
function applyView(v, selectAfter) {
  const prev = S.view; S.view = v;
  document.querySelectorAll(".tabs a").forEach(a => a.dataset.view === v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  const canvasView = v === "exploration" || v === "timeline";
  cv.hidden = !canvasView; $("#legend").hidden = !canvasView; $("#zl").hidden = !canvasView; $("#hint").hidden = !canvasView;
  document.querySelector(".zoomtools").style.display = canvasView ? "contents" : "none";
  $("#vSchema").hidden = v !== "schema"; $("#vIndex").hidden = v !== "index";
  $("#tip").style.display = "none";
  if (v === "schema") renderSchema();
  if (v === "index") renderIndex();
  if (canvasView) {
    if (v === "timeline") timelineLayout(); else mapLayout();
    renderLegend();
    const layoutChange = prev !== v && (prev === "exploration" || prev === "timeline");
    if (!layoutChange) for (const n of N) { n.x = n.tx; n.y = n.ty; }
    let target = selectAfter >= 0 ? {x:N[selectAfter].tx, y:N[selectAfter].ty, k:1.2} : fitCam(N.filter(shown));
    if (v === "timeline" && !(selectAfter >= 0)) {
      const top = -(TL.up + 1) * ROWH - 60, bot = (TL.down + 1) * ROWH + 60, k = Math.min(1, Math.max(0.3, (H - 20) / (bot - top)));
      const x = Math.max(TL.end / 2 * 0, TL.end - DGAP - (W / 2) / k);
      target = {x, y:(top + bot) / 2, k};
    }
    if (prev === v && selectAfter == null) return;
    if (!layoutChange) S.cam = {...target};
    animate(target, layoutChange);
  }
  if (selectAfter != null && selectAfter >= 0) select(selectAfter, false);
}
window.addEventListener("hashchange", () => { const v = location.hash.slice(1); if (["schema", "exploration", "timeline", "index"].includes(v) && v !== S.view) applyView(v); });

function refresh() { renderTable(); renderAnalysis(); if (S.view === "index") renderIndex(); redraw(); }

// ---------- header buttons ----------
$("#bFit").onclick = () => { if (S.view === "exploration" || S.view === "timeline") fit(); else setView("exploration"); };
$("#zFit").onclick = fit;
$("#zIn").onclick = () => zoomAt(1.4); $("#zOut").onclick = () => zoomAt(1 / 1.4);
$("#tClear").onclick = () => select(-1, false);
$("#bRand").onclick = () => { const pool = N.filter(shown); if (!pool.length) return; const n = pool[Math.floor(Math.random() * pool.length)]; if (S.view === "exploration" || S.view === "timeline") select(n.i); else setView("exploration", n.i); };
$("#bAbout").onclick = () => { const a = $("#sAbout"); a.open = true; a.scrollIntoView({behavior:"smooth", block:"nearest"}); };
document.addEventListener("keydown", e => { if (e.key === "Escape" && document.activeElement !== q && S.sel >= 0) select(-1, false); });

// ---------- theme ----------
const onTheme = () => { readColors(); if (S.view === "schema") renderSchema(); redraw(); };
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", onTheme);
new MutationObserver(onTheme).observe(document.documentElement, {attributes:true, attributeFilter:["data-theme"]});

// ---------- start ----------
readColors();
$("#status").innerHTML = D.sample ? `<span style="color:var(--mag)">Preview built from test data · run build_site.py on your output/ for the real map</span>` : `<i>✓</i>Model output loaded · ${fmt(N.length)} aesthetics · ${fmt(LINKS.length)} wiki links`;
renderDetails(); renderFilters(); renderStyle(); renderAnalysis(); renderTable();
if (stage.clientHeight > 560 && stage.clientWidth > 700) $("#legend").open = true;
const ro = new ResizeObserver(() => resize()); ro.observe(stage);
W = stage.clientWidth; H = stage.clientHeight;
const v0 = location.hash.slice(1);
applyView(["schema", "exploration", "timeline", "index"].includes(v0) ? v0 : "exploration");
if (!["schema", "exploration", "timeline", "index"].includes(v0)) history.replaceState(null, "", "#exploration");
document.fonts && document.fonts.ready.then(() => { for (const n of N) n.lc = null; redraw(); });

// ---------- broken wiki images: hide them (replaces inline onerror attributes) ----------
document.addEventListener("error", e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const fig = img.closest("figure.shot");
  (fig || img).remove();
}, true);
})();
