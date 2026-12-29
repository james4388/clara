/** A hand on the keys in three dimensions, that can be turned. The bones are bent until each fingertip rests on its key. */
import { HAND } from './handdata.ts';

type V = [number, number, number];
type M = [V, V, V];
/** A way to hold the hand. Lengths in metres; the tops of the white keys are at height 0. */
export interface Pose {
  /** White keys from the thumb outward: where each finger sits, in key widths from the thumb, and `b` for a black key. */
  keys?: [number, number, number, number, number]; black?: boolean[];
  /** Height of the knuckles and of the wrist. */
  knuckles: number; wrist: number;
  /** How far the knuckles are behind the front edge of the keys (towards the player). */
  back: number;
  /** Bend of the middle and of the nail joint, in degrees, per finger from the pointer to the little one, or one for all. */
  bend: number | number[]; nail: number | number[];
  /** Turn of the hand seen from above, and its tilt towards the little finger, in degrees. */
  turn?: number; tilt?: number;
  /** Fingers held up, by how much. */
  up?: Partial<Record<1 | 2 | 3 | 4 | 5, number>>;
  /** The key each finger holds down. */
  down?: number[];
  /** Where the tip of each finger is on its key, from the front edge. Left out: wherever it falls by itself. */
  reach?: Partial<Record<1 | 2 | 3 | 4 | 5, number>>;
  /** The finger whose last joint is marked. */
  mark?: 2 | 3 | 4 | 5;
}

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V) => Math.sqrt(dot(a, a)), norm = (a: V): V => mul(a, 1 / (len(a) || 1));
/** Rows. */
const rot = (axis: V, a: number): M => { const [x, y, z] = norm(axis), c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]]; };
const app = (m: M, v: V): V => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
const mm = (a: M, b: M): M => { const c = (i: number): V => [b[0][i], b[1][i], b[2][i]], [x, y, z] = [c(0), c(1), c(2)]; return a.map(r => [dot(r, x), dot(r, y), dot(r, z)] as V) as M; };
const RAD = Math.PI / 180;

const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
interface Mesh { n: number; at: Float32Array; normal: Float32Array; joint: Uint8Array; weight: Float32Array; index: Uint16Array; nail: Float32Array; tipOf: Int8Array; pos: V[]; x: V[]; y: V[]; z: V[] }
let mesh: Mesh | null = null;
/** Joints: 0 wrist, 1 to 4 thumb, then five for each finger. The first of each finger's five stays with the palm. */
const FIRST = [1, 6, 11, 16, 21];
function load(): Mesh {
  if (mesh) return mesh;
  const at = Float32Array.from(new Int16Array(bytes(HAND.at).buffer), v => v * HAND.scale), n = at.length / 3, normal = Float32Array.from(new Int8Array(bytes(HAND.normal).buffer), v => v / 127), joint = bytes(HAND.joint), weight = Float32Array.from(bytes(HAND.weight), v => v / 255), index = new Uint16Array(bytes(HAND.index).buffer);
  const r = HAND.rest, pos = r.map(v => v.slice(0, 3) as V), x = r.map(v => v.slice(3, 6) as V), y = r.map(v => v.slice(6, 9) as V), z = r.map(v => v.slice(9, 12) as V);
  // Where the nails are: seen from the last joint, on its upper side, near the tip.
  const nail = new Float32Array(n * 3).fill(9), tipOf = new Int8Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let best = 0; for (let k = 1; k < 4; k++) if (weight[i * 4 + k] > weight[i * 4 + best]) best = k;
    const j = joint[i * 4 + best], f = FIRST.findIndex((a, q) => j >= a + 1 + (q ? 0 : 0) && j <= a + 3 - (q ? 0 : 0) && (q ? j >= a + 2 : j >= 3)); if (f < 0) continue;
    const d = FIRST[f] + 2, p = sub([at[i * 3], at[i * 3 + 1], at[i * 3 + 2]], pos[d]), L = len(sub(pos[d + 1], pos[d])); tipOf[i] = f;
    nail[i * 3] = dot(p, x[d]); nail[i * 3 + 1] = -dot(p, z[d]) - L * 0.86; nail[i * 3 + 2] = dot(p, y[d]);
  }
  return (mesh = { n, at, normal, joint, weight, index, nail, tipOf, pos, x, y, z });
}

const KEY = 0.0235, LONG = 0.15, BLACK = 0.095, HIGH = 0.0125, DIP = 0.0095;
const BLACKS = [1, 1, 0, 1, 1, 1, 0];

export interface Posed { at: Float32Array; normal: Float32Array; wrist: V; arm: V; tips: V[]; knuckle: V[]; /** The last joint of each finger. */ last: V[]; /** How far each fingertip ended from where it should be, in millimetres. */ miss: number[]; angles: number[][] }

/** Bends the hand. The thumb's key is the first white key of the picture plus `first`. */
export function bendHand(p: Pose, first: number): Posed {
  const m = load(), keys = p.keys ?? [0, 1, 2, 3, 4], base = m.pos[11], L = len(sub(base, m.pos[0]));
  // The palm: turned about the knuckle of the middle finger.
  const restPitch = Math.atan2(base[1] - m.pos[0][1], m.pos[0][2] - base[2]), pitch = Math.asin(Math.max(-1, Math.min(1, (p.knuckles - p.wrist) / L))) - restPitch;
  const palm = mm(rot([0, 1, 0], (p.turn ?? 0) * RAD), mm(rot([1, 0, 0], pitch), rot([0, 0, 1], (p.tilt ?? 0) * RAD)));
  const centre: V = [(first + keys[2] + 0.5) * KEY, p.knuckles, LONG + p.back], place = (v: V): V => add(app(palm, sub(v, base)), centre);
  const R: M[] = m.pos.map(() => palm), at: V[] = m.pos.map(place), tips: V[] = [], miss: number[] = [], angles: number[][] = [];
  const bend = (f: number) => (Array.isArray(p.bend) ? p.bend[f - 1] : p.bend) * RAD, nail = (f: number) => (Array.isArray(p.nail) ? p.nail[f - 1] : p.nail) * RAD;

  /** Puts the joints of one finger, from its angles. */
  const chain = (f: number, a: number[]) => {
    const j = FIRST[f]; let turn: M;
    if (f === 0) turn = mm(palm, mm(rot(m.y[1], a[0]), rot(m.x[1], a[1]))); else turn = mm(palm, mm(rot(m.y[j], a[0]), rot(m.x[j], -a[1])));
    R[j] = turn; let q = at[j];
    for (let k = 1; k <= 3; k++) { q = add(q, app(turn, sub(m.pos[j + k], m.pos[j + k - 1]))); at[j + k] = q; if (k < 3) { const i = j + k; turn = mm(turn, rot(m.x[i], -(f === 0 ? a[k + 1] : a[k + 1]))); } R[j + k] = turn; }
  };
  const lowest = (f: number): V => { let low: V = [0, 9, 0]; for (let i = 0; i < m.n; i++) if (m.tipOf[i] === f) { const v = skin(i); if (v[1] < low[1]) low = v; } return low; };
  const skin = (i: number): V => { let v: V = [0, 0, 0]; const s: V = [m.at[i * 3], m.at[i * 3 + 1], m.at[i * 3 + 2]]; for (let k = 0; k < 4; k++) { const w = m.weight[i * 4 + k]; if (!w) continue; const j = m.joint[i * 4 + k]; v = add(v, mul(add(app(R[j], sub(s, m.pos[j])), at[j]), w)); } return v; };

  for (let f = 0; f < 5; f++) {
    const id = (f + 1) as 1 | 2 | 3 | 4 | 5, x = (first + keys[f] + 0.5) * KEY, floor = (p.black?.[f] ? HIGH : 0) - (p.down?.includes(id) ? DIP * 0.75 : 0) + (p.up?.[id] ?? 0), want = p.reach?.[id];
    const rest = f === 0 ? [0, 0, 12 * RAD, 14 * RAD] : [0, 35 * RAD, bend(f), nail(f)], ease = f === 0 ? [0.25, 0.25, 0.6, 0.5] : [0.2, 0.02, p.reach?.[id] === undefined ? 1.2 : 0.35, p.reach?.[id] === undefined ? 1.2 : 0.8]; let a = [...rest];
    // Small steps downhill: the tip on its key, and otherwise as close to the wanted shape as it goes.
    const cost = (b: number[]): number[] => { chain(f, b); const t = lowest(f), e = [(t[0] - x) * 1000, (t[1] - floor) * 1400, want === undefined ? 0 : (t[2] - (LONG - want)) * 700]; return [...e, ...b.map((v, i) => (v - rest[i]) * ease[i] * 4)]; };
    let mu = 1; let c = cost(a), s = c.reduce((q, v) => q + v * v, 0);
    for (let it = 0; it < 40; it++) {
      const J = a.map((_, i) => { const b = [...a]; b[i] += 0.004; return cost(b).map((v, k) => (v - c[k]) / 0.004); });
      const A = J.map((u, i) => J.map((w, k) => u.reduce((q, v, z) => q + v * w[z], 0) + (i === k ? mu * 50 : 0))), g = J.map(u => -u.reduce((q, v, z) => q + v * c[z], 0)), d = solve(A, g), b = a.map((v, i) => v + Math.max(-0.3, Math.min(0.3, d[i]))), c2 = cost(b), s2 = c2.reduce((q, v) => q + v * v, 0);
      if (s2 < s) { a = b; c = c2; const gain = s - s2; s = s2; mu = Math.max(1e-3, mu / 3); if (gain < 1e-5) break; } else { mu *= 4; if (mu > 1e6) break; }
    }
    chain(f, a); const t = lowest(f); tips.push(t); miss.push(Math.hypot(t[0] - x, t[1] - floor) * 1000); angles.push(a.map(v => Math.round(v / RAD)));
  }
  const out = new Float32Array(m.n * 3), nn = new Float32Array(m.n * 3);
  for (let i = 0; i < m.n; i++) { const v = skin(i); let q: V = [0, 0, 0]; const s: V = [m.normal[i * 3], m.normal[i * 3 + 1], m.normal[i * 3 + 2]]; for (let k = 0; k < 4; k++) { const w = m.weight[i * 4 + k]; if (w) q = add(q, mul(app(R[m.joint[i * 4 + k]], s), w)); } out.set(v, i * 3); nn.set(norm(q), i * 3); }
  const wrist = at[0];
  return { at: out, normal: nn, wrist, arm: norm(app(palm, [0, 0, 1])), tips, knuckle: FIRST.map(j => at[j]), last: FIRST.map(j => at[j + 2]), miss, angles };
}
function solve(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i] || 1e-9; for (let k = 0; k < n; k++) if (k !== i) { const f = M[k][i] / d; for (let z = i; z <= n; z++) M[k][z] -= f * M[i][z]; } }
  return M.map((r, i) => r[n] / (r[i] || 1e-9));
}

// ---- drawing
interface Part { at: number[]; normal: number[]; colour: number[]; index: number[] }
const part = (): Part => ({ at: [], normal: [], colour: [], index: [] });
/** A box with its upper edges taken off. `hinge` lets the front go down. */
function box(o: Part, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: V, down = 0, bevel = 0.0008) {
  const ring = (y: number, e: number): V[] => [[x0 + e, y, z0 + e], [x1 - e, y, z0 + e], [x1 - e, y, z1 - e], [x0 + e, y, z1 - e]], drop = (v: V): V => [v[0], v[1] - down * (v[2] - z0) / (z1 - z0), v[2]];
  const quad = (q: V[]) => { const k = o.at.length / 3, n = norm(cross(sub(q[1], q[0]), sub(q[2], q[0]))); for (const v of q) { o.at.push(...v); o.normal.push(...n); o.colour.push(...c); } o.index.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const a = ring(y0, 0).map(drop), b = ring(y1 - bevel, 0).map(drop), t = ring(y1, bevel).map(drop);
  quad([t[3], t[2], t[1], t[0]]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad([a[j], a[i], b[i], b[j]].reverse() as V[]); quad([b[j], b[i], t[i], t[j]].reverse() as V[]); }
}
export interface HandLook { skin: V; sleeve: V; played: V; back: V }
const VS = `#version 300 es
in vec3 at; in vec3 normal; in vec3 colour; in vec3 nail; uniform mat4 view, light; out vec3 n, c, w, l, k;
void main() { n = normal; c = colour; w = at; k = nail; vec4 q = light * vec4(at, 1.); l = q.xyz * .5 + .5; gl_Position = view * vec4(at, 1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow; in vec3 n, c, w, l, k; uniform vec3 eye, sun; uniform sampler2DShadow map; uniform float skin; out vec4 o;
float shade() { float s = 0.; for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) s += texture(map, vec3(l.xy + vec2(i, j) * .0016, l.z - .0025)); return s / 25.; }
void main() {
  vec3 N = normalize(n), E = normalize(eye - w), H = normalize(sun + E); if (dot(N, E) < 0. && skin < .5) N = -N;
  float s = shade(), d = max(dot(N, sun), 0.), wrap = max((dot(N, sun) + .45) / 1.45, 0.), sky = .5 + .5 * N.y, rim = pow(1. - max(dot(N, E), 0.), 3.); vec3 b = c, r; float g = pow(max(dot(N, H), 0.), 60.) * .16;
  if (skin > .5) {
    // The nail, with a paler edge at its tip.
    vec2 q = vec2(k.x / .0056, k.y / .0066); float e = pow(abs(q.x), 2.6) + pow(abs(q.y), 2.6), on = k.z > .001 ? 1. - smoothstep(.86, 1.02, e) : 0., ring = k.z > .001 ? smoothstep(1.35, 1.02, e) * (1. - on) : 0.;
    b = mix(b, mix(vec3(.93, .72, .66), vec3(.97, .90, .85), smoothstep(.55, .8, q.y)), on * .9); b *= 1. - ring * .16; g = mix(.05 * pow(max(dot(N, H), 0.), 14.), .3 * pow(max(dot(N, H), 0.), 50.), on);
    r = b * (vec3(.36, .33, .36) * (.55 + .45 * sky) + vec3(1., .95, .88) * .78 * wrap * mix(.42, 1., s)) + vec3(.16, .03, .01) * (1. - d) * wrap * .5 + b * rim * .16;
  } else r = b * (vec3(.42, .42, .47) * (.4 + .6 * sky) + vec3(1., .96, .9) * .72 * d * mix(.28, 1., s));
  o = vec4(pow(r + g * s, vec3(.95)), 1.);
}`;
const DV = `#version 300 es
in vec3 at; uniform mat4 view; void main() { gl_Position = view * vec4(at, 1.); }`, DF = `#version 300 es
precision mediump float; void main() {}`;

const persp = (fov: number, asp: number, n: number, f: number) => { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
const ortho = (s: number, n: number, f: number) => [1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1];
const look = (e: V, t: V) => { const z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; };
const m4 = (a: number[], b: number[]) => { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o; };

export type Side = 'side' | 'close' | 'front' | 'above' | 'player';
/** Turn, height and distance of the eye. */
const SIDES: Record<Side, [number, number, number]> = { side: [-78, 9, 0.4], close: [-101, 5, 0.17], front: [-155, 22, 0.42], above: [-12, 70, 0.42], player: [-32, 30, 0.42] };

export class HandView {
  readonly canvas = document.createElement('canvas');
  /** Called after each picture, to put words beside it. */
  drawn: () => void = () => {};
  private seen: number[] = [];
  private gl: WebGL2RenderingContext | null;
  private meshes: { vao: WebGLVertexArrayObject; n: number; skin: boolean }[] = [];
  private prog!: WebGLProgram; private dprog!: WebGLProgram; private map!: WebGLTexture; private fb!: WebGLFramebuffer;
  private yaw = SIDES.side[0]; private lift = SIDES.side[1]; private far = 0.4; private near = false; private centre: V = [0, 0, 0]; private left = false;
  look: HandLook = { skin: [0.86, 0.62, 0.5], sleeve: [0.2, 0.42, 0.47], played: [1, 0.62, 0.4], back: [0.11, 0.09, 0.13] };
  posed: Posed | null = null;

  constructor() {
    const gl = (this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })); this.canvas.className = 'hand3d'; if (!gl) return;
    const make = (v: string, f: string) => { const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as [number, string][]) { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) ?? ''); gl.attachShader(p, h); } ['at', 'normal', 'colour', 'nail'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); return p; };
    this.prog = make(VS, FS); this.dprog = make(DV, DF);
    this.map = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.map); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1024, 1024); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.fb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.map, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let on: { x: number; y: number } | null = null; const c = this.canvas;
    c.addEventListener('pointerdown', e => { on = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', e => { if (!on) return; this.yaw -= (e.clientX - on.x) * 0.5; this.lift = Math.max(-4, Math.min(86, this.lift + (e.clientY - on.y) * 0.4)); on = { x: e.clientX, y: e.clientY }; this.draw(); });
    const up = () => { on = null; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  }
  get works() { return !!this.gl; }
  from(s: Side) { [this.yaw, this.lift, this.far] = SIDES[s]; this.near = s === 'close'; this.draw(); }

  /** The hand in this pose, its thumb on the white key `thumb` (0 is a C). */
  set(p: Pose, hand: 'R' | 'L' = 'R', thumb = 0) {
    const gl = this.gl; if (!gl) return; this.left = hand === 'L';
    // The left hand is the right one in a mirror, so the keys are mirrored with it.
    const first = 3, h = (this.posed = bendHand(p, first)), m = load(), keys = p.keys ?? [0, 1, 2, 3, 4], held = new Set((p.down ?? []).filter(f => !p.black?.[f - 1]).map(f => first + keys[f - 1])), heldBlack = new Set((p.down ?? []).filter(f => p.black?.[f - 1]).map(f => first + keys[f - 1]));
    const board = part(), count = 11, white: V = [0.93, 0.91, 0.86], dark: V = [0.09, 0.08, 0.1], step = (i: number) => (((this.left ? thumb - i + first : thumb + i - first) % 7) + 7) % 7;
    for (let i = 0; i < count; i++) {
      const x = i * KEY; box(board, x + 0.0004, x + KEY - 0.0004, -0.02, 0, 0, LONG, held.has(i) ? this.look.played : white, held.has(i) ? DIP * 1.1 : 0);
      // A black key to the right of this one, or in the mirror the one to its left.
      const s = step(i), has = this.left ? BLACKS[(s + 6) % 7] : BLACKS[s]; if (has && i < count - 1) box(board, x + KEY - 0.0055, x + KEY + 0.0055, -0.01, HIGH, 0, BLACK, heldBlack.has(i + 0.5) ? mul(this.look.played, 0.75) : dark, heldBlack.has(i + 0.5) ? DIP * 0.8 : 0, 0.0018);
    }
    box(board, -0.004, count * KEY + 0.004, -0.05, -0.021, 0, LONG - 0.004, [0.2, 0.14, 0.14]); box(board, -0.004, count * KEY + 0.004, -0.05, 0.03, -0.02, -0.001, [0.17, 0.12, 0.13]); box(board, -0.004, count * KEY + 0.004, -0.004, 0.0015, -0.001, 0.003, [0.64, 0.1, 0.23]);
    const sleeve = this.arm(h), skin: Part = { at: [...h.at], normal: [...h.normal], colour: this.tint(p, h), index: [...m.index] };
    this.meshes = [this.upload(board), this.upload(sleeve), this.upload(skin, m.nail)]; this.centre = [(first + 2.5) * KEY, 0.028, LONG + 0.012]; this.draw();
  }
  /** The colour of the skin, with a glow around a marked joint. */
  private tint(p: Pose, h: Posed): number[] {
    const m = load(), f = p.mark ? p.mark - 1 : -1, at = f > 0 ? h.last[f] : null;
    return Array.from({ length: m.n }, (_, i) => { if (!at || (m.tipOf[i] !== f && !(m.weight[i * 4] && m.joint[i * 4] > FIRST[f] && m.joint[i * 4] <= FIRST[f] + 3))) return this.look.skin; const d = len(sub([h.at[i * 3], h.at[i * 3 + 1], h.at[i * 3 + 2]], at)), g = Math.max(0, Math.min(1, (0.0155 - d) / 0.005)); return this.look.skin.map((v, k) => v + ([0.95, 0.16, 0.2][k] - v) * g * 0.8) as V; }).flat();
  }
  /** A sleeve from the wrist on, so that the line of the arm shows. */
  private arm(h: Posed): Part {
    const o = part(), rings = 9, seg = 28, dir = norm([h.arm[0] * 0.4, h.arm[1] * 0.3 - Math.max(0, h.wrist[1] - 0.055) * 14 + Math.max(0, 0.03 - h.wrist[1]) * 14, h.arm[2]]), side = norm(cross([0, 1, 0], dir)), up = cross(dir, side), start = add(h.wrist, mul(dir, -0.004 - Math.max(0, h.wrist[1] - 0.055) * 0.12)), wide = 1 + Math.max(0, h.wrist[1] - 0.055) * 3;
    for (let r = 0; r <= rings; r++) { const t = r / rings, cuff = r === 0 ? 0.94 : r === 1 ? 1.03 : 1, a = (0.034 + t * 0.012) * cuff * wide, b = (0.025 + t * 0.015) * cuff * wide, c = add(start, mul(dir, r === 0 ? 0 : r === 1 ? 0.0035 : t * 0.16)); for (let i = 0; i < seg; i++) { const q = i / seg * 2 * Math.PI, n = norm(add(mul(side, Math.cos(q) / a), mul(up, Math.sin(q) / b))); o.at.push(...add(c, add(mul(side, Math.cos(q) * a), mul(up, Math.sin(q) * b)))); o.normal.push(...(r === 0 ? norm(sub(n, mul(dir, 0.8))) : n)); o.colour.push(...mul(this.look.sleeve, r < 2 ? 1.12 : 1)); } }
    for (let r = 0; r < rings; r++) for (let i = 0; i < seg; i++) { const a = r * seg + i, b = r * seg + (i + 1) % seg; o.index.push(a, a + seg, b, b, a + seg, b + seg); }
    return o;
  }
  private upload(p: Part, nail?: Float32Array) {
    const gl = this.gl!, vao = gl.createVertexArray()!; gl.bindVertexArray(vao); const put = (i: number, a: Float32Array) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); };
    put(0, new Float32Array(p.at)); put(1, new Float32Array(p.normal)); put(2, new Float32Array(p.colour)); if (nail) put(3, nail); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(p.index), gl.STATIC_DRAW); gl.bindVertexArray(null);
    return { vao, n: p.index.length, skin: !!nail };
  }
  draw() {
    const gl = this.gl, c = this.canvas; if (!gl || !this.meshes.length) return; const dpr = Math.min(3, devicePixelRatio || 1), w = Math.round((c.clientWidth || 480) * dpr), h = Math.round((c.clientHeight || 320) * dpr); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const t: V = this.lift > 60 ? add(this.centre, [0, 0, -0.03]) : this.near && this.posed ? add(this.posed.tips[1], [0.004, 0.021, 0.014]) : this.centre, sun = norm([-0.35, 1, 0.42] as V), light = m4(ortho(0.2, 0.05, 0.9), look(add(t, mul(sun, 0.45)), t));
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, 1024, 1024); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.dprog); gl.uniformMatrix4fv(gl.getUniformLocation(this.dprog, 'view'), false, light); for (const m of this.meshes) { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); }
    const y = this.yaw * RAD, l = this.lift * RAD, far = this.far * Math.max(1, 1.25 / (w / h)), eye = add(t, mul([Math.sin(y) * Math.cos(l), Math.sin(l), Math.cos(y) * Math.cos(l)] as V, far)), view = m4(persp(30 * RAD, w / h, 0.05, 2), look(eye, t)); if (this.left) for (const i of [0, 4, 8, 12]) view[i] = -view[i]; this.seen = view;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(this.prog); const u = (n: string) => gl.getUniformLocation(this.prog, n);
    gl.uniformMatrix4fv(u('view'), false, view); gl.uniformMatrix4fv(u('light'), false, light); gl.uniform3fv(u('eye'), eye); gl.uniform3fv(u('sun'), sun); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.map); gl.uniform1i(u('map'), 0);
    for (const m of this.meshes) { gl.uniform1f(u('skin'), m.skin ? 1 : 0); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); } gl.bindVertexArray(null); this.drawn();
  }
  /** Where a point of the hand is on the canvas, in parts of its width and height. */
  spot(v: readonly number[]): [number, number] { const m = this.seen, w = m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15]; return [(m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12]) / w / 2 + 0.5, 0.5 - (m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13]) / w / 2]; }
}
