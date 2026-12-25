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

const SECCOL = { c0: 0x1d4ed8, c1: 0xb45309, c2: 0xb91c1c, c3: 0x0b2a6e, c4: 0x6d28d9 };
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
        star.position.set(lerp(9, 4.6, eOut(k)), -0.1 + Math.sin(t * 1.6) * 0.08, 0);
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

// =====================================================================
// 投影片本身的 3D 版：封面六角形、章節頁（停留在畫面上持續動）
// =====================================================================
const FONT_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json';
let FONT = null;
const fontP = fetch(FONT_URL).then((r) => r.json()).then((j) => (FONT = j)).catch(() => null);
function textShapes(text, size) {
  const f = FONT, sc = size / f.resolution, shapes = []; let off = 0;
  for (const ch of text) {
    const g = f.glyphs[ch] || f.glyphs['?']; if (!g) continue;
    const p = new THREE.ShapePath(), o = (g.o || '').split(' ');
    for (let i = 0; i < o.length;) {
      const a = o[i++], N = () => +o[i++];
      if (a === 'm') p.moveTo(N() * sc + off, N() * sc);
      else if (a === 'l') p.lineTo(N() * sc + off, N() * sc);
      else if (a === 'q') { const x = N() * sc + off, y = N() * sc, x1 = N() * sc + off, y1 = N() * sc; p.quadraticCurveTo(x1, y1, x, y); }
      else if (a === 'b') { const x = N() * sc + off, y = N() * sc, x1 = N() * sc + off, y1 = N() * sc, x2 = N() * sc + off, y2 = N() * sc; p.bezierCurveTo(x1, y1, x2, y2, x, y); }
    }
    shapes.push(...p.toShapes()); off += g.ha * sc;
  }
  return shapes;
}
function hexShape(r) { const s = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = Math.PI / 2 + (i * Math.PI) / 3; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; }
const FONT_TC = '"Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei","PingFang TC",sans-serif';
// 六角形正面貼圖：漸層＋光澤＋圓形玻璃框＋字
function hexFace(c1, c2, ch) {
  const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, S, S);
  const gl = x.createLinearGradient(0, 0, 0, S * 0.6); gl.addColorStop(0, 'rgba(255,255,255,.18)'); gl.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gl; x.fillRect(0, 0, S, S);
  x.fillStyle = 'rgba(255,255,255,.07)'; for (let yy = 0; yy < S; yy += 28) for (let xx = (yy / 28) % 2 ? 14 : 0; xx < S; xx += 28) { x.beginPath(); x.arc(xx, yy, 3, 0, 7); x.fill(); }
  x.beginPath(); x.arc(S / 2, S / 2, S * 0.26, 0, 7); x.fillStyle = 'rgba(255,255,255,.16)'; x.fill(); x.lineWidth = 10; x.strokeStyle = 'rgba(255,255,255,.6)'; x.stroke();
  if (ch) { x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 22; x.shadowOffsetY = 10; x.font = `900 ${ch.length > 1 ? 270 : 330}px ${FONT_TC}`; x.fillText(ch, S / 2, S / 2 + 12); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function hexPrism(r, c1, c2, ch) {
  const geo = new THREE.ExtrudeGeometry(hexShape(r), { depth: r * 0.28, bevelEnabled: true, bevelThickness: r * 0.07, bevelSize: r * 0.07, bevelSegments: 6, curveSegments: 1 });
  geo.translate(0, 0, -r * 0.14);
  const tex = hexFace(c1, c2, ch); tex.repeat.set(1 / (2 * r), 1 / (2 * r)); tex.offset.set(0.5, 0.5);
  const face = new THREE.MeshPhysicalMaterial({ toneMapped: false, map: tex, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.18, envMapIntensity: 0.15 });
  const side = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  const m = new THREE.Mesh(geo, [face, side]); m.castShadow = true; return m;
}
function bannerTex(c1, c2, title, w, h, pad) {
  const W2 = 2048, H2 = Math.round((W2 * h) / w), cv = document.createElement('canvas'); cv.width = W2; cv.height = H2; const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, W2, 0); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, W2, H2);
  const gl = x.createLinearGradient(0, 0, 0, H2); gl.addColorStop(0, 'rgba(255,255,255,.3)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)'); x.fillStyle = gl; x.fillRect(0, 0, W2, H2);
  x.fillStyle = 'rgba(255,255,255,.08)'; for (let yy = 0; yy < H2; yy += 30) for (let xx = (yy / 30) % 2 ? 15 : 0; xx < W2; xx += 30) { x.beginPath(); x.arc(xx, yy, 3.2, 0, 7); x.fill(); }
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 20; x.shadowOffsetY = 10;
  let fs = H2 * 0.5; x.font = `900 ${fs}px ${FONT_TC}`; x.letterSpacing = fs * 0.12 + 'px';
  const avail = W2 * (1 - pad) - 80; while (x.measureText(title).width > avail && fs > 40) { fs -= 8; x.font = `900 ${fs}px ${FONT_TC}`; x.letterSpacing = fs * 0.12 + 'px'; }
  x.fillText(title, W2 * pad + (W2 * (1 - pad)) / 2, H2 / 2 + fs * 0.04);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const SLIDES = {
  // 封面：四個 3D 六角形（翻轉落下後持續浮動，輪流翻面）
  coverHex(aspect, opt) {
    const scene = new THREE.Scene(); scene.environment = env();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.5));
    const k = new THREE.DirectionalLight(0xffffff, 1.8); k.position.set(3, 6, 8); scene.add(k);
    const f = new THREE.DirectionalLight(0xffffff, 0.8); f.position.set(-4, -2, 6); scene.add(f);
    const cam = new THREE.PerspectiveCamera(20, aspect, 0.1, 100); cam.position.set(0, 0, 10.2); cam.lookAt(0, 0, 0);
    const items = opt.hexes || [];
    const sp = 1.838, x0 = (-(items.length - 1) * sp) / 2;
    const hx = items.map((h, i) => { const m = hexPrism(1, h.c1, h.c2, h.text); scene.add(m); return { m, x: x0 + i * sp }; });
    return {
      scene, camera: cam,
      update(t) {
        hx.forEach((o, i) => {
          const s = t - 0.1 - i * 0.15, k1 = clamp(s / 1.0);
          const land = eBack(k1), drop = 1 - eOut(k1);
          const flipCycle = 5.0, fc = (t - 2.2 - i * 1.1) % (flipCycle * items.length / 2), flip = t > 2.2 && fc >= 0 && fc < 0.9 ? eIO(fc / 0.9) * Math.PI * 2 : 0;
          o.m.position.set(o.x, drop * 3.2 + (t > 1.2 ? Math.sin((t - 1.2) * 2 + i * 0.8) * 0.06 : 0), 0);
          o.m.rotation.set((t > 1.2 ? Math.sin(t * 1.3 + i) * 0.06 : 0), (1 - eOut(k1)) * -Math.PI * 2 + Math.sin(t * 0.9 + i * 0.7) * 0.18 + flip, (1 - eOut(k1)) * 0.4);
          o.m.scale.setScalar(Math.max(0.001, k1 > 0 ? lerp(0.4, 1, land) : 0));
        });
      },
    };
  },
  // 章節頁：3D 六角形＋立體數字＋展開的標題橫幅
  section(aspect, opt) {
    const scene = new THREE.Scene(); scene.environment = env();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.7));
    const k = new THREE.DirectionalLight(0xffffff, 2.4); k.position.set(-4, 7, 10); k.castShadow = true; k.shadow.mapSize.set(1024, 1024); Object.assign(k.shadow.camera, { left: -10, right: 10, top: 7, bottom: -7, near: 1, far: 40 }); k.shadow.radius = 6; k.shadow.bias = -0.0005; scene.add(k);
    const f = new THREE.DirectionalLight(0xffffff, 0.7); f.position.set(5, -3, 6); scene.add(f);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.ShadowMaterial({ opacity: 0.12 })); wall.position.z = -1.6; wall.receiveShadow = true; scene.add(wall);
    const cam = new THREE.PerspectiveCamera(30, aspect, 0.1, 100); cam.position.set(0, 0, 16); cam.lookAt(0, 0, 0);
    const [hc1, hc2, bc1, bc2] = opt.colors;
    const root = new THREE.Group(); scene.add(root);
    // 六角形
    const R0 = 1.9, hex = hexPrism(R0, hc1, hc2, FONT ? '' : opt.num); hex.position.set(-3.1, 0, 0.3); root.add(hex);
    // 立體數字
    let num = null;
    if (FONT) {
      const g = new THREE.ExtrudeGeometry(textShapes(opt.num, 1.25), { depth: 0.32, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.035, bevelSegments: 5, curveSegments: 10 });
      g.computeBoundingBox(); const bb = g.boundingBox; g.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, 0);
      num = new THREE.Mesh(g, gloss(0xffffff, { roughness: 0.15 })); num.castShadow = true; num.position.set(0, 0, R0 * 0.21); hex.add(num);
    }
    // 標題橫幅（從左邊展開）
    const bw = 8.2, bh = 2.6;
    const bgeo = ext(rr(bw, bh, 0.55), 0.3, 0.07, 6);
    const btex = bannerTex(bc1, bc2, opt.title, bw, bh, 0.27); btex.repeat.set(1 / bw, 1 / bh); btex.offset.set(0.5, 0.5);
    const banner = new THREE.Mesh(bgeo, [new THREE.MeshPhysicalMaterial({ toneMapped: false, map: btex, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.18, envMapIntensity: 0.15 }), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(bc2), roughness: 0.3, clearcoat: 1 })]);
    banner.castShadow = true; banner.position.x = bw / 2;
    const pivot = new THREE.Group(); pivot.position.set(-3.1 - 0.4, 0, -0.1); pivot.add(banner); root.add(pivot);
    // 背景漂浮的小六角形與十字
    const deco = [];
    for (let i = 0; i < 14; i++) {
      const r = (q) => { const v = Math.sin(i * 91.7 + q * 37.3) * 43758.5; return v - Math.floor(v); };
      const m = i % 3 ? new THREE.Mesh(new THREE.ExtrudeGeometry(hexShape(0.35), { depth: 0.12, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3 }), gloss(new THREE.Color(i % 2 ? hc1 : bc2), { transparent: true, opacity: 0.85 }))
        : new THREE.Mesh(plusG, gloss(0xffffff));
      m.userData = { x: -8 + r(1) * 16, y: -4.2 + r(2) * 8.4, z: -1.2 + r(3) * 0.8, s: 0.5 + r(4) * 0.7, sp: 0.2 + r(5) * 0.4, ph: r(6) * 6.28 };
      if (Math.abs(m.userData.y) < 1.7 && m.userData.x > -5.6 && m.userData.x < 5.4) m.userData.y += m.userData.y > 0 ? 2 : -2;
      m.castShadow = true; scene.add(m); deco.push(m);
    }
    return {
      scene, camera: cam,
      update(t) {
        const kh = clamp(t / 1.1);
        hex.position.set(lerp(-11, -3.1, eOut(kh)), lerp(-3, 0, eOut(kh)), 0.3);
        hex.rotation.set(0, (1 - eOut(kh)) * -Math.PI * 3 + Math.sin(t * 0.8) * 0.12, (1 - eOut(kh)) * -0.6);
        hex.scale.setScalar(Math.max(0.001, eBack(kh)));
        if (num) { const kn = clamp((t - 0.8) / 0.6); num.scale.set(1, 1, Math.max(0.001, eBack(kn))); num.position.z = R0 * 0.21 + (1 - eOut(kn)) * 0.8; num.rotation.y = Math.sin(t * 1.4) * 0.12; }
        const kb = clamp((t - 0.9) / 0.9);
        pivot.scale.set(Math.max(0.001, eOut(kb)), 1, 1); banner.rotation.x = (1 - eOut(kb)) * 0.8;
        root.rotation.set(Math.sin(t * 0.6) * 0.04, Math.sin(t * 0.45) * 0.1, 0); root.position.y = Math.sin(t * 0.9) * 0.08;
        deco.forEach((m) => { const u = m.userData, a = eOut(clamp((t - 0.4) / 1.2)); m.position.set(u.x + Math.sin(t * u.sp + u.ph) * 0.3, u.y + Math.cos(t * u.sp * 0.8 + u.ph) * 0.25, u.z); m.rotation.set(t * u.sp + u.ph, t * u.sp * 0.7, u.ph); m.scale.setScalar(u.s * Math.max(0.001, a)); });
      },
    };
  },
};
// 持續播放（停留在該頁時一直動），回傳停止函式
export async function slide(kind, host, opt = {}) {
  if (kind === 'section') await Promise.race([fontP, new Promise((r) => setTimeout(r, 2500))]);
  const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5, 2400 / w)); R.setSize(w, h, false);
  const cv = R.domElement; cv.className = 'kx3d';
  host.appendChild(cv);
  const S = SLIDES[kind](w / h, opt);
  let raf = 0, alive = true; const t0 = performance.now();
  const frame = () => { if (!alive) return; const t = window.__kfxT != null ? window.__kfxT : (performance.now() - t0) / 1000; S.update(t); R.render(S.scene, S.camera); if (window.__kfxT == null) raf = requestAnimationFrame(frame); };
  window.__kfxFrame = () => { S.update(window.__kfxT); R.render(S.scene, S.camera); };
  frame();
  return () => { alive = false; cancelAnimationFrame(raf); if (cv.parentNode === host) host.removeChild(cv); };
}

// ---- 封面 3D（原本版型：四個六角形＋標題卡＋日期）----
function coverCardTex(squad, chief, w, h) {
  const W2 = 2048, H2 = Math.round((W2 * h) / w), cv = document.createElement('canvas'); cv.width = W2; cv.height = H2; const x = cv.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W2, H2);
  const gl = x.createLinearGradient(0, 0, 0, H2); gl.addColorStop(0, 'rgba(241,245,249,0)'); gl.addColorStop(1, 'rgba(226,232,240,.55)'); x.fillStyle = gl; x.fillRect(0, 0, W2, H2);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const fit = (t, size, maxW, wt) => { let f = size; x.font = `${wt} ${f}px ${FONT_TC}`; while (x.measureText(t).width > maxW && f > 30) { f -= 6; x.font = `${wt} ${f}px ${FONT_TC}`; } return f; };
  x.fillStyle = '#1e293b'; fit(squad, H2 * 0.22, W2 * 0.82, 900); x.letterSpacing = '6px'; x.fillText(squad, W2 / 2, H2 * 0.27);
  const bw = W2 * 0.78, bg = x.createLinearGradient((W2 - bw) / 2, 0, (W2 + bw) / 2, 0); bg.addColorStop(0, '#3b82f6'); bg.addColorStop(0.5, '#a855f7'); bg.addColorStop(1, '#ef4444');
  x.fillStyle = bg; x.beginPath(); x.roundRect((W2 - bw) / 2, H2 * 0.47, bw, H2 * 0.045, H2 * 0.03); x.fill();
  x.letterSpacing = '0px'; fit(chief, H2 * 0.27, W2 * 0.85, 900);
  const tw = x.measureText(chief).width, cg = x.createLinearGradient(W2 / 2 - tw / 2, 0, W2 / 2 + tw / 2, 0); cg.addColorStop(0, '#1d4ed8'); cg.addColorStop(1, '#0891b2');
  x.fillStyle = cg; x.fillText(chief, W2 / 2, H2 * 0.73);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function pillTex(text, w, h) {
  const W2 = 1536, H2 = Math.round((W2 * h) / w), cv = document.createElement('canvas'); cv.width = W2; cv.height = H2; const x = cv.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W2, H2);
  x.fillStyle = '#475569'; x.textAlign = 'center'; x.textBaseline = 'middle'; let f = H2 * 0.5; x.font = `800 ${f}px ${FONT_TC}`; x.letterSpacing = '8px';
  while (x.measureText(text).width > W2 * 0.88 && f > 20) { f -= 4; x.font = `800 ${f}px ${FONT_TC}`; }
  x.fillText(text, W2 / 2, H2 / 2 + 4);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
SCENES.cover3d = (aspect, opt) => {
  const ST = opt.style || 'A', ORB = 'DEFGH'.includes(ST);
  const scene = new THREE.Scene(); scene.environment = env();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-3, 6, 10); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -10, right: 10, top: 7, bottom: -7, near: 1, far: 40 }); key.shadow.radius = 8; key.shadow.bias = -0.0005; scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.7); fill.position.set(5, -2, 7); scene.add(fill);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.ShadowMaterial({ opacity: ST === 'B' ? 0 : 0.1 })); wall.position.z = -1.4; wall.receiveShadow = true; scene.add(wall);
  const cam = new THREE.PerspectiveCamera(30, aspect, 0.1, 100); cam.position.set(0, 0, 16); cam.lookAt(0, 0, 0);
  // B：夜間舞台（反光地板＋聚光＋光點）
  let glow = null;
  if ('BEFG'.includes(ST)) {
    if (ST !== 'E') scene.children.filter((o) => o.isHemisphereLight).forEach((o) => (o.intensity = 0.3));
    const spot = new THREE.SpotLight(0xbfd7ff, 260, 40, 0.5, 0.6, 1.5); spot.position.set(0, 12, 6); spot.target.position.set(0, -1, 0); spot.castShadow = true; scene.add(spot, spot.target);
    
    const pg = new THREE.SphereGeometry(0.05, 8, 6); glow = [];
    for (let i = 0; i < 70; i++) { const r = (q) => { const v = Math.sin(i * 12.9 + q * 7.7) * 43758.5; return v - Math.floor(v); }; const m = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ color: ST === 'G' ? [0xfde68a, 0xfbbf24, 0xffffff][i % 3] : ST === 'E' ? [0x38bdf8, 0xffffff, 0x93c5fd][i % 3] : [0x60a5fa, 0xfbbf24, 0xf472b6, 0xffffff][i % 4], transparent: true, opacity: 0.9, toneMapped: false })); m.userData = { x: -9 + r(1) * 18, y: -3.8 + r(2) * 9, z: -4 + r(3) * 5, sp: 0.1 + r(4) * 0.3, ph: r(5) * 6.28, s: 0.6 + r(6) * 1.4 }; scene.add(m); glow.push(m); }
  }
  // C：蜂巢牆（後方白色六角形波浪起伏）
  let comb = null;
  if (ST === 'C') {
    const g = new THREE.ExtrudeGeometry(hexShape(0.5), { depth: 0.3, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3 });
    const pos = []; const dx = 0.5 * 1.732 + 0.1, dy = 0.75 + 0.09;
    for (let r = -6; r <= 6; r++) for (let c = -10; c <= 10; c++) pos.push([c * dx + (r % 2 ? dx / 2 : 0), r * dy]);
    comb = new THREE.InstancedMesh(g, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.35, clearcoat: 0.6 }), pos.length); comb.userData.pos = pos; comb.castShadow = true; comb.receiveShadow = true; scene.add(comb);
    wall.position.z = -2.2;
  }
  // D：中央立體生命之星，六角形繞著它轉一圈再排好
  let star = null, rings = null, confetti = null;
  if (ORB) {
    star = ST === 'G' ? starOfLife(0x1e40af, 0xf5c542) : starOfLife(0x2563eb, 0xffffff); star.position.set(0, 0.7, -2.2); scene.add(star);
    if (ST === 'G') star.traverse((o) => { if (o.isMesh && o.material.color && o.material.color.getHex() !== 0xf5c542) { o.material = o.material.clone(); o.material.metalness = 0.55; o.material.roughness = 0.18; } else if (o.isMesh) { o.material = o.material.clone(); o.material.metalness = 1; o.material.roughness = 0.22; } });
  }
  if ('EFG'.includes(ST)) {
    rings = new THREE.Group(); const rc = ST === 'G' ? [0xfbbf24, 0xfde68a, 0xf59e0b] : ST === 'F' ? [0xf472b6, 0x60a5fa, 0xfbbf24] : [0x38bdf8, 0x93c5fd, 0xffffff];
    [1.9, 2.25, 2.6].forEach((r, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 12, 160), new THREE.MeshBasicMaterial({ color: rc[i], toneMapped: false, transparent: true, opacity: 0.9 })); m.rotation.set(Math.PI / 2 + (i - 1) * 0.5, i * 0.6, 0); m.userData.sp = [0.6, -0.45, 0.35][i]; rings.add(m); });
    scene.add(rings);
  }
  if (ST === 'H') {
    const N = 160; confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.08), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), N);
    const cc = [0xef4444, 0xf59e0b, 0x22c55e, 0x3b82f6, 0xa855f7, 0xec4899, 0xfacc15]; const col = new THREE.Color();
    confetti.userData.p = []; for (let i = 0; i < N; i++) { const r = (q) => { const v = Math.sin(i * 31.7 + q * 11.3) * 43758.5; return v - Math.floor(v); }; confetti.userData.p.push({ x: -9 + r(1) * 18, z: -2 + r(2) * 4, sp: 0.6 + r(3) * 0.9, ph: r(4) * 12, rs: 2 + r(5) * 4, sw: r(6) * 6 }); confetti.setColorAt(i, col.setHex(cc[i % cc.length])); }
    scene.add(confetti);
  }
  // 六角形
  const items = opt.hexes || [], R1 = 1.12, sp = R1 * 1.732 + 0.22, x0 = (-(items.length - 1) * sp) / 2;
  const hx = items.map((h, i) => { const m = hexPrism(R1, h.c1, h.c2, h.text); scene.add(m); return { m, x: x0 + i * sp }; });
  // 標題卡
  const cw = 7.4, ch = 2.5;
  const ctex = coverCardTex(opt.squad || '', opt.chief || '', cw, ch); ctex.repeat.set(1 / cw, 1 / ch); ctex.offset.set(0.5, 0.5);
  const card = new THREE.Mesh(ext(rr(cw, ch, 0.42), 0.22, 0.06, 6), [new THREE.MeshPhysicalMaterial({ map: ctex, toneMapped: false, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.1, envMapIntensity: 0.1 }), gloss(0xffffff)]);
  card.castShadow = true; scene.add(card);
  if (ST === 'G') { const gold = new THREE.MeshPhysicalMaterial({ color: 0xf5c542, metalness: 1, roughness: 0.22, clearcoat: 1 }); hx.forEach((o) => (o.m.material = [o.m.material[0], gold])); card.material = [card.material[0], gold]; }
  // 日期膠囊
  let pill = null;
  if (opt.date) { const pw = 5.2, ph = 0.62, pt = pillTex(opt.date, pw, ph); pt.repeat.set(1 / pw, 1 / ph); pt.offset.set(0.5, 0.5); pill = new THREE.Mesh(ext(rr(pw, ph, 0.31), 0.12, 0.04, 5), [new THREE.MeshPhysicalMaterial({ map: pt, toneMapped: false, roughness: 0.4, envMapIntensity: 0.1 }), gloss(0xffffff)]); pill.castShadow = true; scene.add(pill); }
  // 漂浮裝飾
  const cols = items.map((h) => h.c2).concat(['#ffffff']);
  const deco = [];
  for (let i = 0; i < (ST === 'C' || ST === 'B' ? 0 : 16); i++) {
    const r = (q) => { const v = Math.sin(i * 57.3 + q * 23.1) * 43758.5; return v - Math.floor(v); };
    const col = cols[i % cols.length];
    const m = i % 4 === 3 ? new THREE.Mesh(plusG, gloss(0xffffff)) : new THREE.Mesh(new THREE.ExtrudeGeometry(hexShape(0.3), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3 }), gloss(new THREE.Color(col), { transparent: true, opacity: 0.9 }));
    let x = -7.6 + r(1) * 15.2, y = -4.1 + r(2) * 8.2; if (Math.abs(x) < 4.6 && y > -3.6 && y < 3.2) x = x < 0 ? x - 4 : x + 4;
    m.userData = { x, y, z: -1 + r(3) * 0.6, s: 0.5 + r(4) * 0.8, sp: 0.2 + r(5) * 0.35, ph: r(6) * 6.28 }; m.castShadow = true; scene.add(m); deco.push(m);
  }
  return {
    scene, camera: cam,
    update(t) {
      hx.forEach((o, i) => {
        const k1 = clamp((t - 0.1 - i * 0.15) / 1.0), cyc = items.length * 2.4, fc = (t - 2.6 - i * 2.4) % cyc;
        const flip = t > 2.6 && fc >= 0 && fc < 0.9 ? eIO(fc / 0.9) * Math.PI * 2 : 0;
        o.m.position.set(o.x, 2.05 + (1 - eOut(k1)) * 5 + (t > 1.2 ? Math.sin((t - 1.2) * 1.8 + i * 0.9) * 0.07 : 0), 0.2);
        if (ORB) { const ko = eIO(clamp((t - 0.2) / 2.4)), an = t * 2.2 + (i / items.length) * Math.PI * 2, orb = [Math.cos(an) * 4.2, 0.7 + Math.sin(an) * 1.2, Math.sin(an) * 2]; o.m.position.set(lerp(orb[0], o.x, ko), lerp(orb[1], 2.05, ko) + (t > 2.6 ? Math.sin((t - 2.6) * 1.8 + i * 0.9) * 0.07 : 0), lerp(orb[2], 0.6, ko)); }
        o.m.rotation.set(t > 1.2 ? Math.sin(t * 1.2 + i) * 0.05 : 0, (1 - eOut(k1)) * -Math.PI * 2 + Math.sin(t * 0.8 + i * 0.7) * 0.16 + flip, (1 - eOut(k1)) * 0.5);
        o.m.scale.setScalar(Math.max(0.001, k1 > 0 ? lerp(0.4, 1, eBack(k1)) : 0));
      });
      const kc = clamp((t - 0.9) / 0.9);
      card.position.set(0, -1.25 - (1 - eOut(kc)) * 4, 0.1); card.rotation.set((1 - eOut(kc)) * -1.2 + Math.sin(t * 0.7) * 0.03, Math.sin(t * 0.5) * 0.06, 0); card.scale.setScalar(Math.max(0.001, eBack(kc)));
      if (pill) { const kp = clamp((t - 1.4) / 0.7); pill.position.set(0, -3.15 - (1 - eOut(kp)) * 1.5, 0.1); pill.rotation.set((1 - eOut(kp)) * -1, Math.sin(t * 0.5 + 1) * 0.05, 0); pill.scale.setScalar(Math.max(0.001, eOut(kp))); }
      key.position.set(-3 + Math.sin(t * 0.35) * 3, 6, 10);
      if (glow) glow.forEach((m) => { const u = m.userData; m.position.set(u.x + Math.sin(t * u.sp + u.ph) * 0.4, u.y + ((t * u.sp * 0.6 + u.ph) % 2) * 0.6, u.z); m.scale.setScalar(u.s * (0.6 + 0.4 * Math.sin(t * 3 + u.ph))); });
      if (comb) { const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1); comb.userData.pos.forEach(([x, y], i) => { const d = Math.hypot(x, y), a = eOut(clamp((t - d * 0.06) / 0.8)); const z = -2 + Math.sin(d * 1.1 - t * 2.2) * 0.18 * a - (1 - a) * 3; q4.setFromEuler(new THREE.Euler(0, 0, 0)); m4.compose(new THREE.Vector3(x, y, z), q4, one.clone().multiplyScalar(Math.max(0.001, a))); comb.setMatrixAt(i, m4); }); comb.instanceMatrix.needsUpdate = true; }
      if (star) {
        const ks = eBack(clamp((t - 0.1) / 1.2)), kg = eIO(clamp((t - 2.2) / 1.2));
        const fin = ST === 'E' ? [5.6, 0.1, -0.8, 1.6] : ST === 'F' ? [-5.8, -1.3, -0.4, 1.15] : [5.7, -1.3, -0.4, 1.15];
        star.scale.setScalar(lerp(2.4, fin[3], kg) * Math.max(0.001, ks)); star.rotation.y = t * (ST === 'E' ? 0.3 : 0.6);
        star.position.set(lerp(0, fin[0], kg), lerp(0.7, fin[1], kg) + Math.sin(t * 0.8) * 0.1, lerp(-2.2, fin[2], kg));
        if (rings) { rings.position.copy(star.position); rings.scale.setScalar(star.scale.x / 2.4 * (1 + 0.04 * Math.sin(t * 2))); rings.children.forEach((r) => (r.rotation.z += 0 , r.rotation.y = t * r.userData.sp)); }
      }
      if (confetti) { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1); confetti.userData.p.forEach((c, i) => { const yy = 5.5 - (((t + c.ph) * c.sp) % 11); e.set(t * c.rs + c.sw, t * c.rs * 0.7, c.sw); q.setFromEuler(e); v.set(c.x + Math.sin(t * 1.5 + c.sw) * 0.4, yy, c.z); m4.compose(v, q, sc); confetti.setMatrixAt(i, m4); }); confetti.instanceMatrix.needsUpdate = true; }
      deco.forEach((m) => { const u = m.userData, a = eOut(clamp((t - 0.5) / 1.2)); m.position.set(u.x + Math.sin(t * u.sp + u.ph) * 0.3, u.y + Math.cos(t * u.sp * 0.8 + u.ph) * 0.25, u.z); m.rotation.set(t * u.sp + u.ph, t * u.sp * 0.7, u.ph); m.scale.setScalar(u.s * Math.max(0.001, a)); });
    },
  };
};
