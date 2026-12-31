// Everything that stands in the pictures. Made of cylinders, balls and bands, as the poster painters did it.
import * as THREE from 'three';
import { flat, glow, ink } from './press.mjs';
export const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, ramp = (t, a, b) => clamp((t - a) / (b - a)), ease = (k) => k * k * k * (k * (k * 6 - 15) + 10), E = (t, a, b) => ease(ramp(t, a, b)), out = (t, a, b) => 1 - (1 - ramp(t, a, b)) ** 3;
/** Falls, hits, and trembles a little. */
export const fall = (t, a, long = 0.5) => { const k = ramp(t, a, a + long); return k < 1 ? k * k : 1 - 0.05 * Math.exp(-(t - a - long) * 5) * Math.abs(Math.sin((t - a - long) * 16)); };
export const group = (...kids) => { const g = new THREE.Group(); g.add(...kids.filter(Boolean)); return g; };
export const mesh = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (a, b, h, n = 48, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open), ball = (r, n = 40) => new THREE.SphereGeometry(r, n, n / 2), lathe = (pts, n = 72) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), n);
export const FONT = { lime: 'Lime, LimeX', jost: 'Jost, JostX', mono: 'Mono, MonoX' };
/** A canvas as a texture. draw(c, w, h) in its own units; `res` pixels per unit. */
export function drawn(w, h, draw, res = 1) {
  const c = document.createElement('canvas'); Object.assign(c, { width: Math.round(w * res), height: Math.round(h * res) }); const x = c.getContext('2d'); x.scale(res, res); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16;
  t.redo = (...a) => { x.clearRect(0, 0, w, h); x.globalAlpha = 1; draw(x, w, h, ...a); t.needsUpdate = true; }; t.redo(); return t;
}
export const card = (w, h, tex, o = {}) => mesh(new THREE.PlaneGeometry(w, h), ink(o.inks ?? ['#8d8d8d', '#e6e6e6', '#ffffff'], { map: tex, cut: o.cut ?? 0.5, clear: o.clear, ...o }));
export function text(c, s, x, y, size, { font = 'jost', weight = 600, color = '#000', align = 'center', gap = 0, max = 0 } = {}) {
  c.font = `${weight} ${size}px ${FONT[font]}`; c.letterSpacing = `${gap}px`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = color; let w = c.measureText(s).width - gap;
  if (max && w > max) { size *= max / w; gap *= max / w; c.font = `${weight} ${size}px ${FONT[font]}`; c.letterSpacing = `${gap}px`; w = c.measureText(s).width - gap; }
  c.fillText(s, align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, y); c.letterSpacing = '0px'; return w;
}
/** A track along points [x, z], as wide as a real one. */
export function track(points, { rail = ['#6f8b99', '#cfdcdc', '#fff'], wood = ['#0b1522', '#16283a', '#2a4157'], step = 0.72, from = 0, to = 1, y = 0, ties = true, width = 0.075 } = {}) {
  const curve = points.length > 2 ? new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal') : new THREE.LineCurve3(...points.map(([x, z]) => new THREE.Vector3(x, y, z))), long = curve.getLength(), n = Math.ceil(long / (points.length > 2 ? 0.4 : 4)), g = new THREE.Group(), p = new THREE.Vector3(), d = new THREE.Vector3();
  const at = (k, side, h) => { curve.getPointAt(clamp(k), p); curve.getTangentAt(clamp(k), d); return [p.x - d.z * side, y + h, p.z + d.x * side]; };
  for (const s of [-0.75, 0.75]) { const v = [], idx = []; for (let i = 0; i <= n; i++) { const k = from + ((to - from) * i) / n; v.push(...at(k, s - width, 0.2), ...at(k, s + width, 0.2), ...at(k, s + width, 0.04), ...at(k, s - width, 0.04)); if (i) { const a = (i - 1) * 4, b = i * 4; for (const [q, w] of [[0, 1], [1, 2], [3, 0]]) idx.push(a + q, b + q, a + w, a + w, b + q, b + w); } } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); q.setIndex(idx); q.computeVertexNormals(); g.add(new THREE.Mesh(q, ink(rail, { span: [0.4, 0.95] }))); }
  if (ties) { const m = Math.floor((long * (to - from)) / step), t = new THREE.InstancedMesh(box(2.5, 0.1, 0.26), ink(wood), m), o = new THREE.Object3D(); for (let i = 0; i < m; i++) { const k = from + ((i + 0.5) * step) / long; curve.getPointAt(clamp(k), p); curve.getTangentAt(clamp(k), d); o.position.set(p.x, y, p.z); o.rotation.y = Math.atan2(d.x, d.z); o.updateMatrix(); t.setMatrixAt(i, o.matrix); } t.frustumCulled = false; g.add(t); }
  g.curve = curve; g.long = long; return g;
}
// ---- the train. A streamliner: one shape, pulled along.
const W = 1.55, LOW = 0.55, TOP = 4.0;
const section = (u, k) => { const a = u * Math.PI, c = Math.cos(a), s = Math.sin(a), e = 0.62; return [Math.sign(c) * Math.abs(c) ** e * W * k, LOW + (TOP - LOW) * s ** e * (0.35 + 0.65 * k)]; };
function hull(z0, z1, nose, u0 = 0, u1 = 1, off = 0, rows = 44, cols = 48) {
  const v = [], idx = []; for (let i = 0; i <= rows; i++) { const q = i / rows, z = z0 + (z1 - z0) * (nose ? 1 - (1 - q) ** 2 : q), k = nose ? Math.sqrt(clamp(1 - (clamp(1 - (z - z0) / nose)) ** 2.3)) : 1; for (let j = 0; j <= cols; j++) { const u = mix(u0, u1, j / cols), [x, y] = section(u, k), a = u * Math.PI; v.push(x + off * Math.cos(a), y + off * Math.sin(a), -(z - off * (1 - k))); if (i && j) { const a1 = (i - 1) * (cols + 1) + j, b1 = i * (cols + 1) + j; idx.push(a1 - 1, a1, b1 - 1, a1, b1, b1 - 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** The engine looks along +z. inks: body, band: the shining stripes. */
export function engine({ body = ['#07101c', '#173049', '#5c8296'], band = ['#a8863e', '#f0cf86', '#fff4d6'], lamp = '#ffe9b0', long = 15 } = {}) {
  const g = new THREE.Group(), b = ink(body, { span: [0.32, 0.92], rim: '#9fc3cc', rimly: 0.35 }), s = ink(band, { span: [0.2, 0.7] });
  g.add(mesh(hull(0, long, 4.6), b)); for (const u of [0.1, 0.135, 0.17]) for (const m of [0, 1]) g.add(mesh(hull(0.35, long, 4.6, m ? 1 - u - 0.012 : u, m ? 1 - u : u + 0.012, 0.025, 40, 2), s));
  g.add(mesh(hull(2.6, 4.2, 0, 0.36, 0.64, 0.02, 4, 24), ink(['#040a12', '#0c1a28', '#7fa0ac'], { span: [0.5, 1] })), mesh(box(2.9, 0.5, long - 1.6), ink(['#04080f', '#0a1420', '#1b2c3c']), 0, 0.42, -long / 2 - 0.6));
  const L = (x, y, z, r) => { const l = group(mesh(tube(r * 1.3, r * 1.3, 0.3), s, x, y, z, Math.PI / 2), mesh(tube(r, r, 0.34), flat(lamp), x, y, z, Math.PI / 2)); g.add(l); return l; };
  L(0, 2.65, 0.02, 0.24); L(-0.8, 1.15, -0.55, 0.15); L(0.8, 1.15, -0.55, 0.15); g.halos = [glow(lamp, 5, 0.9), glow(lamp, 2.2, 0.8), glow(lamp, 2.2, 0.8)]; g.halos[0].position.set(0, 2.65, 0.6); g.halos[1].position.set(-0.8, 1.15, 0.1); g.halos[2].position.set(0.8, 1.15, 0.1); g.add(...g.halos);
  const cap = new THREE.Shape(); for (let i = 0; i <= 40; i++) { const [x, y] = section(i / 40, 1); i ? cap.lineTo(x, y) : cap.moveTo(x, y); } g.add(mesh(new THREE.ShapeGeometry(cap), b, 0, 0, -long)); for (const x of [-0.9, 0.9]) { const h = glow('#ff5a36', 1.9, 0.95); h.position.set(x, 1.3, -long - 0.15); g.add(h, mesh(tube(0.15, 0.15, 0.1), flat('#ff7a50'), x, 1.3, -long - 0.05, Math.PI / 2)); }
  for (const x of [-0.95, 0.95]) g.add(mesh(tube(0.09, 0.09, 0.7), s, x, 0.72, -0.35, Math.PI / 2), mesh(tube(0.26, 0.26, 0.08), s, x, 0.72, 0.05, Math.PI / 2)); return g;
}
export function carriage({ body = ['#07101c', '#173049', '#5c8296'], band = ['#a8863e', '#f0cf86', '#fff4d6'], light = '#ffdf9a', long = 17, tail = false } = {}) {
  const g = new THREE.Group(), b = ink(body, { span: [0.32, 0.92], rim: '#9fc3cc', rimly: 0.3 }), s = ink(band, { span: [0.2, 0.7] }); g.add(mesh(hull(0, long, 0, 0, 1, 0, 1), b), mesh(box(2.7, 0.5, long - 1), ink(['#04080f', '#0a1420', '#1b2c3c']), 0, 0.42, -long / 2));
  const end = new THREE.Shape(); for (let i = 0; i <= 40; i++) { const [x, y] = section(i / 40, 1); i ? end.lineTo(x, y) : end.moveTo(x, y); } g.add(mesh(new THREE.ShapeGeometry(end), b, 0, 0, 0), mesh(new THREE.ShapeGeometry(end), b, 0, 0, -long));
  for (const m of [0, 1]) for (const u of [0.1, 0.17]) g.add(mesh(hull(0, long, 0, m ? 1 - u - 0.01 : u, m ? 1 - u : u + 0.01, 0.025, 1, 2), s));
  const w = new THREE.InstancedMesh(box(0.06, 0.95, 1.15), flat(light), 18), o = new THREE.Object3D(); for (let i = 0; i < 18; i++) { o.position.set(i % 2 ? 1.53 : -1.53, 2.55, -1.4 - (i >> 1) * 1.78); o.updateMatrix(); w.setMatrixAt(i, o.matrix); } w.frustumCulled = false; g.add(w);
  if (tail) for (const x of [-1, 1]) { const h = glow('#ff5a36', 1.7, 0.95); h.position.set(x, 1.2, -long - 0.1); g.add(h, mesh(tube(0.13, 0.13, 0.1), flat('#ff7a50'), x, 1.2, -long - 0.04, Math.PI / 2)); } return g;
}
/** The whole train, nose at z = 0, the rest behind it (towards -z). */
export function train(n = 4, o = {}) { const g = new THREE.Group(); g.add(engine(o)); for (let i = 0; i < n; i++) { const c = carriage({ ...o, tail: i === n - 1 }); c.position.z = -15.5 - i * 17.6; g.add(c); } return g; }
/** A driving wheel, seen from its side (it turns around x). */
export function wheel(r = 1, inks = { rim: ['#12202e', '#3c5b6c', '#e8f0e8'], spoke: ['#2b0d0a', '#a5301f', '#f08a5a'] }) {
  const g = new THREE.Group(), a = ink(inks.rim, { span: [0.25, 0.85] }), b = ink(inks.spoke, { span: [0.25, 0.8] }); g.add(mesh(new THREE.TorusGeometry(r, r * 0.055, 24, 96), a, 0, 0, 0, 0, Math.PI / 2), mesh(tube(r * 0.99, r * 0.99, r * 0.16, 96, true), a, 0, 0, 0, 0, 0, Math.PI / 2), mesh(new THREE.TorusGeometry(r * 0.88, r * 0.05, 20, 96), b, 0, 0, 0, 0, Math.PI / 2));
  for (let i = 0; i < 14; i++) { const q = mesh(tube(r * 0.028, r * 0.045, r * 0.82, 14), b, 0, 0, 0); const h = new THREE.Group(); q.position.y = r * 0.46; h.add(q); h.rotation.x = (i / 14) * TAU; g.add(h); }
  g.add(mesh(tube(r * 0.17, r * 0.17, r * 0.3), b, 0, 0, 0, 0, 0, Math.PI / 2), mesh(tube(r * 0.08, r * 0.08, r * 0.36), a, 0, 0, 0, 0, 0, Math.PI / 2)); const w = new THREE.Shape(); w.absarc(0, 0, r * 0.84, 0.6, Math.PI - 0.6); w.closePath(); const c = mesh(new THREE.ExtrudeGeometry(w, { depth: r * 0.12, bevelEnabled: false }), b, 0, 0, 0, 0, Math.PI / 2); c.position.x = -r * 0.06; g.add(c); return g;
}
export function clock(r = 3) {
  const g = new THREE.Group(), iron = ink(['#0a1420', '#29455a', '#a9c5c6'], { span: [0.25, 0.9] }), gold = ink(['#7a5a20', '#e2b85c', '#fff0c4'], { span: [0.2, 0.75] });
  const face = drawn(1000, 1000, (c) => { const k = c.createRadialGradient(430, 380, 60, 500, 500, 540); k.addColorStop(0, '#fffaf0'); k.addColorStop(0.55, '#f8e6bb'); k.addColorStop(1, '#dda55a'); c.fillStyle = k; c.beginPath(); c.arc(500, 500, 498, 0, TAU); c.fill(); c.translate(500, 500);
    for (let i = 0; i < 60; i++) { c.save(); c.rotate((i / 60) * TAU); c.fillStyle = '#13202e'; if (i % 5) c.fillRect(-4, -470, 8, 26); else { c.beginPath(); c.moveTo(-(i % 15 ? 15 : 28), -470); c.lineTo(i % 15 ? 15 : 28, -470); c.lineTo(i % 15 ? 9 : 18, -345); c.lineTo(-(i % 15 ? 9 : 18), -345); c.fill(); } c.restore(); } c.setTransform(1, 0, 0, 1, 0, 0); }, 1);
  g.add(mesh(new THREE.CircleGeometry(r, 128), ink(['#777', '#eee', '#fff'], { map: face, cut: 0.12, flat: 1 })), mesh(new THREE.TorusGeometry(r * 1.05, r * 0.085, 28, 128), iron), mesh(new THREE.TorusGeometry(r * 0.985, r * 0.025, 16, 128), gold), mesh(tube(r * 1.12, r * 1.12, r * 0.5, 96, true), iron, 0, 0, -r * 0.26, Math.PI / 2));
  const hand = (long, wide, z, m) => { const s = new THREE.Shape(); s.moveTo(-wide, -long * 0.2); s.lineTo(wide, -long * 0.2); s.lineTo(wide * 0.62, long * 0.86); s.lineTo(0, long); s.lineTo(-wide * 0.62, long * 0.86); s.closePath(); const o = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }), m, 0, 0, z); g.add(o); return o; };
  const dark = flat('#101c2a'), h = hand(r * 0.6, r * 0.055, 0.06, dark), m = hand(r * 0.9, r * 0.04, 0.12, dark), s = hand(r * 0.92, r * 0.012, 0.18, flat('#c23a22')); g.add(mesh(tube(r * 0.075, r * 0.075, 0.3), gold, 0, 0, 0.12, Math.PI / 2));
  /** seconds after 23:59. The second hand steps, like the ones on a platform. */
  g.set = (sec) => { const a = Math.floor(sec), f = sec - a, tick = a + (f < 0.16 ? E(f, 0, 0.16) : 1) - 1 + 1 - (f < 0.16 ? 1 : 0) * 0; s.rotation.z = -((a - 1 + E(f, 0, 0.14)) / 60) * TAU; const min = Math.min(sec, 60) / 60; m.rotation.z = ((1 - (sec >= 60 ? 1 : min * 0.999)) / 60) * TAU; h.rotation.z = ((1 - min) / 720) * TAU; return tick; }; return g;
}
export function semaphore({ arm = '#c8402b', high = 7 } = {}) {
  const iron = ink(['#0a1420', '#2d4a5c', '#b8cfcd']), g = group(mesh(tube(0.09, 0.14, high, 20), iron, 0, high / 2, 0), mesh(lathe([[0, 0.7], [0.05, 0.5], [0.16, 0.32], [0.17, 0.2], [0.1, 0]], 24), iron, 0, high, 0)); const a = new THREE.Group(); a.position.set(0, high - 0.7, 0.2); a.add(mesh(box(2.3, 0.42, 0.06), ink([arm, arm, '#ff8a5e'], { span: [0.3, 1.1] }), 1.15, 0, 0), mesh(box(0.24, 0.42, 0.08), flat('#f4e8cf'), 1.8, 0, 0), mesh(tube(0.24, 0.24, 0.1), iron, -0.3, -0.1, 0, Math.PI / 2)); g.add(a); g.arm = a; const l = glow('#ff4326', 3, 0.95); l.position.set(-0.3, high - 0.8, 0.4); g.add(l); g.lamp = l; return g;
}
export function barrier(long = 9) {
  const g = new THREE.Group(), iron = ink(['#0a1420', '#2d4a5c', '#b8cfcd']); g.add(mesh(box(0.5, 1.5, 0.5), iron, 0, 0.75, 0)); const a = new THREE.Group(); a.position.set(0, 1.35, 0.1); for (let i = 0; i < 12; i++) a.add(mesh(tube(0.13, 0.13, long / 12, 24), ink(i % 2 ? ['#a98e6a', '#f2e4c4', '#fffaf0'] : ['#6e1a10', '#c8402b', '#f5865c'], { span: [0.25, 0.8] }), (i + 0.5) * (long / 12), 0, 0, 0, 0, Math.PI / 2)); a.add(mesh(box(1.1, 0.7, 0.4), iron, -0.7, 0, 0)); const l = glow('#ff4a28', 2.6, 1); l.position.set(long / 2, 0, 0.35); a.add(l, mesh(ball(0.2, 24), flat('#ff6a45'), long / 2, 0, 0.2)); g.add(a); g.arm = a; g.lamp = l; return g;
}
export function person({ coat = ['#0b1420', '#1c3347', '#5a7f90'], hat = null, high = 1.75, bag = null, tall = 1 } = {}) {
  const m = ink(coat, { span: [0.35, 0.95] }), k = high / 1.75, g = group(mesh(lathe([[0.2, 0], [0.3, 0.02], [0.27, 0.55], [0.22, 0.95], [0.27, 1.32], [0.2, 1.44], [0.07, 1.5], [0, 1.5]], 32), m), mesh(ball(0.115, 24), ink(['#6e4630', '#d79a6c', '#ffe0b8']), 0, 1.6, 0)); g.add(hat === 'woman' ? mesh(lathe([[0.24, 0], [0.13, 0.03], [0.12, 0.14], [0, 0.17]], 28), m, 0, 1.63, 0) : mesh(lathe([[0.21, 0], [0.13, 0.02], [0.12, 0.13], [0, 0.15]], 28), m, 0, 1.67, 0));
  if (bag) g.add(mesh(box(0.16, 0.36, 0.5), ink(bag), 0.36, 0.3, 0)); g.scale.setScalar(k); g.scale.y *= tall; return g;
}
export function lamp({ high = 5, light = '#ffe2a0' } = {}) { const iron = ink(['#0a1420', '#2d4a5c', '#b8cfcd']), g = group(mesh(tube(0.06, 0.1, high, 16), iron, 0, high / 2, 0), mesh(lathe([[0.62, 0], [0.5, 0.1], [0.16, 0.32], [0.08, 0.6], [0, 0.6]], 40), iron, 0, high, 0), mesh(ball(0.2, 24), flat(light), 0, high, 0)); const c = glow(light, [high * 1.1, high * 1.02], 0.5, 'cone'); c.position.set(0, high * 0.5, 0); c.faces = true; const h = glow(light, 3.2, 0.9); h.position.set(0, high, 0.1); g.add(c, h); return g; }
