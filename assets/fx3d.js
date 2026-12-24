// 3D 特效模組：救護車、立體生命之星、愛心、十字（three.js 即時建模）
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
R.outputColorSpace = THREE.SRGBColorSpace;
R.toneMapping = THREE.ACESFilmicToneMapping;
R.toneMappingExposure = 1.0;
R.shadowMap.enabled = true;
R.shadowMap.type = THREE.PCFSoftShadowMap;
R.setClearColor(0x000000, 0);

const clamp = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, k) => a + (b - a) * k;
const eOut = (k) => 1 - Math.pow(1 - k, 3);
const eIO = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eBack = (k) => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };

// ---- 環境反射（自建攝影棚光）----
let ENV = null;
function env() {
  if (ENV) return ENV;
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(24, 12, 24), new THREE.MeshBasicMaterial({ color: 0x3b4252, side: THREE.BackSide }));
  room.position.y = 5; s.add(room);
  const panel = (w, h, k, p, r) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(k) })); m.position.set(...p); m.rotation.set(...r); s.add(m); };
  panel(14, 4, 6, [0, 10.9, 0], [Math.PI / 2, 0, 0]);
  panel(6, 8, 3, [11.9, 5, 2], [0, -Math.PI / 2, 0]);
  panel(6, 8, 2, [-11.9, 5, -3], [0, Math.PI / 2, 0]);
  panel(10, 3, 2.5, [0, 4, 11.9], [0, Math.PI, 0]);
  const pm = new THREE.PMREMGenerator(R);
  ENV = pm.fromScene(s, 0.04).texture; pm.dispose();
  return ENV;
}

// ---- 幾何小工具 ----
function rr(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function ext(shape, depth, bevel, seg = 5) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: seg, curveSegments: 16 });
  g.translate(0, 0, -depth / 2); g.computeVertexNormals(); return g;
}
function roundPoly(pts) {
  const s = new THREE.Shape(), n = pts.length;
  const P = (i) => pts[(i + n) % n];
  const cut = (i, toward) => { const a = P(i), b = P(toward), dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), r = Math.min(a[2] || 0, d / 2); return [a[0] + (dx / d) * r, a[1] + (dy / d) * r]; };
  for (let i = 0; i < n; i++) {
    const c = P(i);
    if (!c[2]) { i ? s.lineTo(c[0], c[1]) : s.moveTo(c[0], c[1]); continue; }
    const p1 = cut(i, i - 1), p2 = cut(i, i + 1);
    i ? s.lineTo(p1[0], p1[1]) : s.moveTo(p1[0], p1[1]);
    s.quadraticCurveTo(c[0], c[1], p2[0], p2[1]);
  }
  s.closePath(); return s;
}
const gloss = (color, o = {}) => new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06 }, o));
const shadowAll = (g) => g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

// ---- 生命之星 ----
function starOfLife(armColor, snakeColor) {
  const g = new THREE.Group();
  const arm = ext(rr(0.64, 2.6, 0.07), 0.3, 0.07);
  const am = gloss(armColor);
  for (const a of [0, 60, 120]) { const m = new THREE.Mesh(arm, am); m.rotation.z = (a * Math.PI) / 180; g.add(m); }
  const sm = gloss(snakeColor, { roughness: 0.18 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.05, 24), sm); rod.position.z = 0.3; g.add(rod);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.08, 20, 16), sm); top.position.set(0, 1.03, 0.3); g.add(top);
  const pts = [];
  for (let i = 0; i <= 90; i++) { const t = i / 90, y = -0.88 + t * 1.68, a = t * Math.PI * 2 * 2.25, r = 0.19 - t * 0.04; pts.push(new THREE.Vector3(Math.sin(a) * r, y, 0.3 + Math.cos(a) * r)); }
  const snake = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 200, 0.052, 14), sm); g.add(snake);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 16), sm); head.scale.set(1.35, 0.8, 1); head.position.copy(pts[90]).add(new THREE.Vector3(0.06, 0.02, 0)); g.add(head);
  shadowAll(g); return g;
}

// ---- 救護車車身貼紙（畫在 canvas 上）----
const L = 5.3, H0 = 0.42, H1 = 2.68, LIME = '#c8e61e', RED = '#d4202c';
// 車身側面輪廓（前方為 +x）
const ARCH = 0.66;
function profile() {
  const pts = [[-2.65, H0, 0.12]];
  const arch = (cx) => { for (let i = 0; i <= 24; i++) { const a = Math.PI - (i / 24) * Math.PI; pts.push([cx + Math.cos(a) * ARCH, H0 + Math.sin(a) * ARCH, 0]); } };
  arch(-1.45); arch(1.8);
  pts.push([2.66, H0, 0.1], [2.6, 1.12, 0.26], [1.95, 1.38, 0.3], [1.2, 2.24, 0.1], [1.15, 2.4, 0.16], [0.7, H1, 0.4], [-2.65, H1, 0.36]);
  return pts;
}
function decal(flip, pts) {
  const W = 2048, H = Math.round(W * (H1 + 0.2 - (H0 - 0.2)) / (L + 0.4)), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), S = W / (L + 0.4);
  const X = (wx) => ((flip ? -wx : wx) + L / 2 + 0.2) * S, Y = (wy) => (H1 + 0.2 - wy) * S;
  const rect = (x0, y0, x1, y1, col) => { x.fillStyle = col; const a = X(x0), b = X(x1); x.fillRect(Math.min(a, b), Y(y1), Math.abs(b - a), (y1 - y0) * S); };
  const poly = (p, col, r) => { x.fillStyle = col; x.beginPath(); p.forEach((q, i) => (i ? x.lineTo(X(q[0]), Y(q[1])) : x.moveTo(X(q[0]), Y(q[1])))); x.closePath(); x.fill(); };
  // 只畫在車身上（輪拱挖空）
  x.save(); x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(X(q[0]), Y(q[1])) : x.moveTo(X(q[0]), Y(q[1])))); x.closePath(); x.clip();
  // 下方紅黃格紋
  const cw = 0.38, y0 = 0.46, y1 = 0.8, y2 = 1.14;
  for (let i = 0, xx = -2.75; xx < 0.86; i++, xx += cw) {
    const e = Math.min(xx + cw, 0.86);
    rect(xx, y0, e, y1, i % 2 ? LIME : RED); rect(xx, y1, e, y2, i % 2 ? RED : LIME);
  }
  rect(0.86, y0, 2.9, y2, LIME);
  // 螢光黃腰線＋紅線
  rect(-2.75, 1.14, 2.9, 1.32, LIME); rect(-2.75, 1.32, 2.9, 1.37, RED);
  x.restore();
  // 車窗
  const glass = x.createLinearGradient(0, Y(2.45), 0, Y(1.62)); glass.addColorStop(0, '#2a3a55'); glass.addColorStop(0.45, '#0d1526'); glass.addColorStop(1, '#070b14');
  const rw = (x0, x1, y0b, y1b) => { const a = X(x0), b = X(x1); x.fillStyle = glass; x.beginPath(); x.roundRect(Math.min(a, b), Y(y1b), Math.abs(b - a), (y1b - y0b) * S, 0.08 * S); x.fill(); };
  rw(-2.48, -0.4, 1.64, 2.28); rw(-0.28, 0.72, 1.64, 2.28);
  poly([[0.86, 1.64], [1.72, 1.64], [1.2, 2.2], [0.86, 2.2]], glass);
  // 119 與生命之星（後車窗）
  x.fillStyle = '#2563eb'; x.textBaseline = 'middle'; x.textAlign = 'center';
  x.font = `900 ${0.5 * S}px Arial,"Helvetica Neue",sans-serif`; x.fillText('119', X(-1.62), Y(1.96));
  const sc = X(-0.82), sy = Y(1.96), sr = 0.3 * S, aw = 0.075 * S;
  x.save(); x.translate(sc, sy); x.fillStyle = '#2563eb';
  for (const a of [0, 60, 120]) { x.save(); x.rotate((a * Math.PI) / 180); x.fillRect(-aw, -sr, aw * 2, sr * 2); x.restore(); }
  x.fillStyle = '#fff'; x.fillRect(-0.01 * S, -sr * 0.75, 0.02 * S, sr * 1.5); x.restore();
  // 分隊名稱（車窗下）
  const name = '新北市消防局救護車', maxW = 2.0 * S; let fs = 0.17 * S;
  const F = () => `900 ${fs}px "Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif`;
  x.font = F(); while (x.measureText(name).width > maxW && fs > 10) { fs -= 2; x.font = F(); }
  x.fillStyle = '#0f172a'; x.textAlign = 'center'; x.fillText(name, X(-1.45), Y(1.5));
  // 紅十字（腰線上）
  const cx0 = X(0.55), cy0 = Y(1.23), a1 = 0.06 * S, a2 = 0.2 * S;
  x.fillStyle = '#fff'; x.fillRect(cx0 - a1 - 6, cy0 - a2 - 6, (a1 + 6) * 2, (a2 + 6) * 2); x.fillRect(cx0 - a2 - 6, cy0 - a1 - 6, (a2 + 6) * 2, (a1 + 6) * 2);
  x.fillStyle = RED; x.fillRect(cx0 - a1, cy0 - a2, a1 * 2, a2 * 2); x.fillRect(cx0 - a2, cy0 - a1, a2 * 2, a1 * 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function hoodDecal() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 400; const x = c.getContext('2d');
  x.translate(1024, 0); x.scale(-1, 1); // 反字，從後照鏡看是正的
  x.fillStyle = '#c81e28'; x.font = 'italic 900 380px Arial, "Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('119', 512, 205);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

let AMB = null;
function ambulance() {
  if (AMB) return AMB;
  const g = new THREE.Group();
  const BV = 0.16, pts = profile();
  const body = new THREE.Mesh(ext(roundPoly(pts), 2.16 - 2 * BV, BV, 10), gloss(0xf8fafc, { roughness: 0.24 }));
  g.add(body);
  const glass = gloss(0x0b1220, { roughness: 0.04, metalness: 0.3, envMapIntensity: 1.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 });
  const onEdge = (ax, ay, bx, by, w, hk, off, mat, flipUV) => {
    const a = new THREE.Vector2(ax, ay), b = new THREE.Vector2(bx, by), d = b.clone().sub(a), n = new THREE.Vector2(-d.y, d.x).normalize();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(rr(w, d.length() * hk, 0.12)), mat);
    const mid = a.clone().add(b).multiplyScalar(0.5).add(n.clone().multiplyScalar(off));
    m.position.set(mid.x, mid.y, 0); m.lookAt(mid.x + n.x, mid.y + n.y, 0); g.add(m); return m;
  };
  { const P = (u) => [1.95 - 0.75 * u, 1.38 + 0.86 * u], t = P(0.9), b = P(0.3); onEdge(t[0], t[1], b[0], b[1], 1.66, 1, 0.185, glass); } // 前擋：上緣到警示燈下緣 // 前擋
  // 引擎蓋反字「救護」
  const hood = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.586), new THREE.MeshBasicMaterial({ map: hoodDecal(), toneMapped: false, transparent: true, polygonOffset: true, polygonOffsetFactor: -4 }));
  { const a = new THREE.Vector2(1.95, 1.38), b = new THREE.Vector2(2.6, 1.12), d = b.clone().sub(a), n = new THREE.Vector2(-d.y, d.x).normalize(); const mid = a.clone().add(b).multiplyScalar(0.5).add(n.clone().multiplyScalar(0.17)); hood.position.set(mid.x, mid.y, 0); hood.lookAt(mid.x + n.x, mid.y + n.y, 0); hood.rotateZ(-Math.PI / 2); g.add(hood); }
  // 側面貼紙（格紋、腰線、車窗、119、分隊名）
  for (const f of [0, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.4, H1 - H0 + 0.4), gloss(0xffffff, { map: decal(!!f, pts), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.22 }));
    m.position.set(0, (H0 + H1) / 2, f ? -1.09 : 1.09); if (f) m.rotation.y = Math.PI; g.add(m);
  }
  // 車頭：黑色水箱罩、大燈、黃色下擾流
  const dark = gloss(0x1e293b, { roughness: 0.5, clearcoat: 0.3 });
  const lime = gloss(0xc8e61e, { roughness: 0.3 });
  const chromeM = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 1, roughness: 0.2 });
  const grille = new THREE.Mesh(ext(rr(0.9, 0.24, 0.08), 0.05, 0.03), dark); grille.rotation.y = Math.PI / 2; grille.position.set(2.77, 0.92, 0); g.add(grille);
  for (const y of [0.88, 0.97]) { const c = new THREE.Mesh(ext(rr(1.7, 0.025, 0.012), 0.02, 0.008), chromeM); c.rotation.y = Math.PI / 2; c.position.set(2.81, y, 0); g.add(c); }
  const lowg = new THREE.Mesh(ext(rr(1.0, 0.14, 0.06), 0.05, 0.02), dark); lowg.rotation.y = Math.PI / 2; lowg.position.set(2.86, 0.56, 0); g.add(lowg);
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7d6, emissiveIntensity: 2.2 });
  const lampHousing = gloss(0x111827, { roughness: 0.15 });
  for (const z of [0.66, -0.66]) {
    const h = new THREE.Mesh(ext(rr(0.5, 0.17, 0.07), 0.05, 0.03), lampHousing); h.rotation.y = Math.PI / 2; h.position.set(2.77, 0.97, z); g.add(h);
    const m = new THREE.Mesh(ext(rr(0.2, 0.08, 0.04), 0.04, 0.02), lamp); m.rotation.y = Math.PI / 2; m.position.set(2.81, 0.98, z + (z > 0 ? 0.1 : -0.1)); g.add(m);
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, 0.36), lamp); drl.position.set(2.82, 0.92, z); g.add(drl);
  }
  const bump = new THREE.Mesh(ext(rr(0.3, 0.3, 0.14), 1.9, 0.12, 8), dark); bump.position.set(2.74, 0.5, 0); g.add(bump);
  for (const z of [0.86, -0.86]) { const m = new THREE.Mesh(ext(rr(0.2, 0.22, 0.09), 0.3, 0.06, 6), lime); m.position.set(2.84, 0.52, z); g.add(m); }
  const bump2 = new THREE.Mesh(ext(rr(0.3, 0.3, 0.14), 1.9, 0.12, 8), dark); bump2.position.set(-2.72, 0.46, 0); g.add(bump2);
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 1.5), dark); chassis.position.y = 0.4; g.add(chassis);
  for (const z of [1.2, -1.2]) { const m = new THREE.Mesh(ext(rr(0.12, 0.3, 0.05), 0.14, 0.04), dark); m.position.set(1.7, 1.74, z * 1.02); g.add(m); }
  // 車頂前方紅色長條警示燈＋車頂角燈
  // 車頂中央橢圓形紅色警示燈罩（照參考圖）
  const red = new THREE.MeshPhysicalMaterial({ toneMapped: false, color: 0x8b0f16, emissive: 0xff0000, emissiveIntensity: 0.15, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 });
  const red2 = new THREE.MeshPhysicalMaterial({ toneMapped: false, color: 0xb91c1c, emissive: 0xff1a1a, emissiveIntensity: 0.2, roughness: 0.15, clearcoat: 1 });
  const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.06, 48), dark); domeBase.scale.set(0.46, 1, 0.72); domeBase.position.set(0.28, H1 + 0.17, 0); g.add(domeBase);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), red); dome.scale.set(0.42, 0.22, 0.66); dome.position.set(0.28, H1 + 0.19, 0); g.add(dome);
  const amber = new THREE.MeshPhysicalMaterial({ color: 0xffb020, emissive: 0xff9a00, emissiveIntensity: 0.4, roughness: 0.1, clearcoat: 1 });
  const corner = [];
  for (const [x, z] of [[-2.55, 0.86], [-2.55, -0.86]]) { const c = new THREE.Mesh(ext(rr(0.16, 0.1, 0.04), 0.14, 0.03), amber.clone()); c.position.set(x, H1 + 0.16, z); g.add(c); corner.push(c); }
  // 車頂前緣：白色方燈＋外側紅色小燈
  for (const z of [0.42, -0.42]) { const m = new THREE.Mesh(ext(rr(0.16, 0.2, 0.05), 0.24, 0.03), gloss(0xf1f5f9, { emissive: 0xffffff, emissiveIntensity: 0.2 })); m.position.set(0.98, 2.62, z); m.rotation.z = -1.0; g.add(m); }
  for (const z of [0.82, -0.82]) { const m = new THREE.Mesh(ext(rr(0.08, 0.16, 0.03), 0.12, 0.02), red2); m.position.set(0.9, 2.66, z); m.rotation.z = -1.0; g.add(m); }
  // 車身上緣兩側紅色標示燈
  for (const x of [-0.45, -1.45, -2.35]) for (const z of [1.095, -1.095]) { const m = new THREE.Mesh(ext(rr(0.18, 0.07, 0.03), 0.02, 0.01), red2); m.position.set(x, H1 - 0.08, z); g.add(m); }
  const pr = new THREE.PointLight(0xff2020, 0, 10, 1.6); pr.position.set(0.6, H1 + 0.6, 0.6); g.add(pr);
  const pb = new THREE.PointLight(0xff2020, 0, 10, 1.6); pb.position.set(0.6, H1 + 0.6, -0.6); g.add(pb);
  // 輪子
  const tp = []; { const r0 = 0.24, r1 = 0.43, hw = 0.15, c = 0.09; tp.push(new THREE.Vector2(r0, -hw)); for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI / 2; tp.push(new THREE.Vector2(r1 - c + Math.cos(a) * c, -hw + c + Math.sin(a) * c)); } for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; tp.push(new THREE.Vector2(r1 - c + Math.cos(a) * c, hw - c + Math.sin(a) * c)); } tp.push(new THREE.Vector2(r0, hw)); }
  const tireG = new THREE.LatheGeometry(tp, 48); tireG.rotateX(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(0.25, 0.25, 0.27, 36); rimG.rotateX(Math.PI / 2);
  const hubG = new THREE.CylinderGeometry(0.09, 0.1, 0.31, 24); hubG.rotateX(Math.PI / 2);
  const tire = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.85 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 1, roughness: 0.28 });
  const holeG = new THREE.CylinderGeometry(0.045, 0.045, 0.29, 16); holeG.rotateX(Math.PI / 2);
  const wheels = [];
  for (const x of [1.8, -1.45]) for (const z of [0.93, -0.93]) {
    const w = new THREE.Group(); w.add(new THREE.Mesh(tireG, tire)); w.add(new THREE.Mesh(rimG, rim)); w.add(new THREE.Mesh(hubG, dark));
    for (let i = 0; i < 8; i++) { const hl = new THREE.Mesh(holeG, dark); const an = (i / 8) * Math.PI * 2; hl.position.set(Math.cos(an) * 0.17, Math.sin(an) * 0.17, 0); w.add(hl); }
    w.position.set(x, 0.42, z); g.add(w); wheels.push(w);
  }
  shadowAll(g);
  const flash = (t) => {
    const ph = (t * 1.6) % 1, on = ph < 0.12 || (ph > 0.22 && ph < 0.34) ? 1 : 0, ph2 = ((t * 1.6) + 0.5) % 1, on2 = ph2 < 0.12 || (ph2 > 0.22 && ph2 < 0.34) ? 1 : 0;
    red.emissiveIntensity = on || on2 ? 1.0 : 0.08; red2.emissiveIntensity = on ? 1.0 : 0.15;
    pr.intensity = on ? 28 : on2 ? 10 : 0; pb.intensity = on2 ? 28 : on ? 10 : 0;
    const q = Math.floor(t * 3.5) % 2; corner.forEach((c, k) => (c.material.emissiveIntensity = (k + q) % 2 ? 3 : 0.3));
  };
  AMB = { group: g, wheels, flash };
  return AMB;
}

// ---- 愛心、十字 ----
let HEART = null;
function heart() {
  if (HEART) return HEART;
  const s = new THREE.Shape(), x = 0, y = 0;
  s.moveTo(x + 5, y + 5); s.bezierCurveTo(x + 5, y + 5, x + 4, y, x, y); s.bezierCurveTo(x - 6, y, x - 6, y + 7, x - 6, y + 7);
  s.bezierCurveTo(x - 6, y + 11, x - 3, y + 15.4, x + 5, y + 19); s.bezierCurveTo(x + 12, y + 15.4, x + 16, y + 11, x + 16, y + 7);
  s.bezierCurveTo(x + 16, y + 7, x + 16, y, x + 10, y); s.bezierCurveTo(x + 7, y, x + 5, y + 5, x + 5, y + 5);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: true, bevelThickness: 2.6, bevelSize: 2.2, bevelSegments: 10, curveSegments: 40 });
  geo.center(); geo.rotateZ(Math.PI); geo.scale(0.085, 0.085, 0.085); geo.computeVertexNormals();
  HEART = new THREE.Mesh(geo, gloss(0xe11d48, { roughness: 0.16, sheen: 1, sheenColor: new THREE.Color(0xff8fa3) }));
  shadowAll(HEART); return HEART;
}
const plusG = (() => { const s = new THREE.Shape(), a = 0.17, b = 0.5; s.moveTo(-a, b); s.lineTo(a, b); s.lineTo(a, a); s.lineTo(b, a); s.lineTo(b, -a); s.lineTo(a, -a); s.lineTo(a, -b); s.lineTo(-a, -b); s.lineTo(-a, -a); s.lineTo(-b, -a); s.lineTo(-b, a); s.lineTo(-a, a); s.closePath(); return ext(s, 0.16, 0.05, 4); })();
function crosses(n, spread, mats) {
  const arr = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(plusG, mats[i % mats.length]);
    const r = (k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    m.userData = { x: spread.x[0] + r(1) * (spread.x[1] - spread.x[0]), y: spread.y[0] + r(2) * (spread.y[1] - spread.y[0]), z: spread.z[0] + r(3) * (spread.z[1] - spread.z[0]), s: 0.25 + r(4) * 0.4, sp: 0.3 + r(5) * 0.5, ph: r(6) * 6.28 };
    arr.push(m);
  }
  const update = (t, k = 1) => arr.forEach((m) => { const u = m.userData; m.position.set(u.x + Math.sin(t * 0.6 + u.ph) * 0.3, u.y + ((t * u.sp + u.ph) % 4) - 2, u.z); m.rotation.set(t * u.sp + u.ph, t * u.sp * 1.3, u.ph); m.scale.setScalar(u.s * k); });
  return { arr, update };
}

function lights(scene, shadow) {
  scene.environment = env();
  scene.add(new THREE.HemisphereLight(0xdbe7ff, 0x0b1736, 0.7));
  const k = new THREE.DirectionalLight(0xffffff, 2.4); k.position.set(6, 10, 8);
  if (shadow) { k.castShadow = true; k.shadow.mapSize.set(1024, 1024); Object.assign(k.shadow.camera, { left: -8, right: 8, top: 8, bottom: -4, near: 1, far: 30 }); k.shadow.bias = -0.0004; k.shadow.radius = 4; }
  scene.add(k);
  const fill = new THREE.DirectionalLight(0xffffff, 1.1); fill.position.set(-2, 1, 10); scene.add(fill);
  const rim = new THREE.DirectionalLight(0x7fb0ff, 2.2); rim.position.set(-6, 5, -8); scene.add(rim);
}

const SECCOL = { c1: 0xb45309, c2: 0xb91c1c, c3: 0x0b2a6e, c4: 0x6d28d9 };
const SCENES = {
  cover(aspect) {
    const scene = new THREE.Scene(); lights(scene, true);
    const cam = new THREE.PerspectiveCamera(28, aspect, 0.1, 100);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshPhysicalMaterial({ color: 0x0c1a3d, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const dashM = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.55 });
    const dashes = new THREE.Group();
    for (let i = -14; i <= 14; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.07), dashM); m.rotation.x = -Math.PI / 2; m.position.set(i * 2, 0.01, 1.9); dashes.add(m); }
    scene.add(dashes);
    const A = ambulance(); A.group.position.set(-14, 0, 0); A.group.rotation.y = 0; scene.add(A.group);
    const star = starOfLife(0x2563eb, 0xffffff); star.position.set(1.6, 4.2, -6); scene.add(star);
    const cr = crosses(14, { x: [-9, 9], y: [1, 7], z: [-9, -3] }, [gloss(0xffffff), gloss(0xef4444), gloss(0x60a5fa)]);
    cr.arr.forEach((m) => scene.add(m));
    return {
      scene, camera: cam,
      update(t) {
        const p = eOut(clamp(t / 2.0)), x = lerp(-15, 2.4, p);
        A.group.position.x = x; A.group.position.y = Math.max(0, Math.sin((t - 2.0) * 14) * 0.03 * Math.exp(-(t - 2.0) * 4)) * (t > 2 ? 1 : 0);
        A.group.rotation.z = t > 2 ? -Math.sin((t - 2.0) * 10) * 0.012 * Math.exp(-(t - 2.0) * 3) : 0;
        A.wheels.forEach((w) => (w.rotation.z = -(x + 15) / 0.42));
        A.flash(t); dashes.position.x = 0;
        const s = eBack(clamp((t - 0.7) / 1.3));
        star.scale.setScalar(1.9 * Math.max(0.001, s)); star.rotation.y = (1 - clamp((t - 0.7) / 1.3)) * Math.PI * 2.5 + Math.sin(t * 0.9) * 0.2; star.position.y = lerp(1.5, 4.9, eOut(clamp((t - 0.7) / 1.4)));
        cr.update(t, eOut(clamp((t - 0.3) / 1)));
        const k = eIO(clamp(t / 4.4));
        cam.position.set(lerp(9.5, 5.5, k), lerp(1.2, 2.6, k), lerp(11, 16.5, k)); cam.lookAt(lerp(1.6, 0.2, k), lerp(1.6, 2.7, k), 0);
      },
    };
  },
  sec(aspect, opt) {
    const scene = new THREE.Scene(); lights(scene, false);
    const cam = new THREE.PerspectiveCamera(30, aspect, 0.1, 100); cam.position.set(0, 0, 12); cam.lookAt(0, 0, 0);
    const star = starOfLife(0xffffff, SECCOL[opt.color] || 0x1d4ed8); scene.add(star);
    const cr = crosses(9, { x: [2, 7], y: [-3, 3], z: [-3, 1] }, [gloss(0xffffff), gloss(0xffffff, { opacity: 0.6, transparent: true })]);
    cr.arr.forEach((m) => scene.add(m));
    return {
      scene, camera: cam,
      update(t) {
        const k = clamp(t / 1.3);
        star.scale.setScalar(1.55 * Math.max(0.001, eBack(k)));
        star.rotation.set(Math.sin(t * 0.8) * 0.15, (1 - eOut(k)) * -Math.PI * 3 + 0.4 + Math.sin(t * 1.2) * 0.12, 0);
        star.position.set(lerp(9, 4.2, eOut(k)), -0.1 + Math.sin(t * 1.6) * 0.08, 0);
        cr.update(t, eOut(clamp((t - 0.4) / 0.8)));
      },
    };
  },
  end(aspect) {
    const scene = new THREE.Scene(); lights(scene, false);
    const cam = new THREE.PerspectiveCamera(30, aspect, 0.1, 100); cam.position.set(0, 0, 12); cam.lookAt(0, 0, 0);
    const h = heart(); scene.add(h);
    const cr = crosses(10, { x: [3.2, 6.6], y: [-3, 3], z: [-3, 0] }, [gloss(0xffffff), gloss(0xef4444)]);
    cr.arr.forEach((m) => scene.add(m));
    return {
      scene, camera: cam,
      update(t) {
        const k = eBack(clamp(t / 0.9)), bt = (t % 1.1) / 1.1;
        const beat = 1 + (bt < 0.15 ? Math.sin((bt / 0.15) * Math.PI) * 0.16 : bt < 0.32 ? Math.sin(((bt - 0.15) / 0.17) * Math.PI) * 0.09 : 0);
        h.scale.setScalar(0.8 * Math.max(0.001, k) * (t > 0.9 ? beat : 1));
        h.rotation.set(0.1, Math.sin(t * 1.1) * 0.45 + (1 - clamp(t / 0.9)) * Math.PI * 2, 0);
        h.position.set(4.5, -1.0, 0);
        cr.update(t, eOut(clamp((t - 0.3) / 0.8)));
      },
    };
  },
};

// 測試或錄影時可以用 window.__kfxT 固定時間
export function play(kind, host, opt = {}) {
  const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5, 2400 / w));
  R.setSize(w, h, false);
  const cv = R.domElement; cv.className = 'kx3d';
  if (opt.before && opt.before.parentNode === host) host.insertBefore(cv, opt.before); else host.appendChild(cv);
  const S = SCENES[kind](w / h, opt);
  let raf = 0, alive = true; const t0 = performance.now();
  const frame = () => { if (!alive) return; const t = window.__kfxT != null ? window.__kfxT : (performance.now() - t0) / 1000; S.update(t); R.render(S.scene, S.camera); if (window.__kfxT == null) raf = requestAnimationFrame(frame); };
  window.__kfxFrame = () => { S.update(window.__kfxT); R.render(S.scene, S.camera); };
  frame();
  return () => { alive = false; cancelAnimationFrame(raf); if (cv.parentNode === host) host.removeChild(cv); };
}
export function warm() { env(); ambulance(); heart(); }
