/*
 * The inner loops of KeyNet (engine/src/listen/net.ts), compiled to WebAssembly so that a tablet hears without effort.
 * `plain` in kernels.ts holds the same six loops in TypeScript. They use the same places in memory and give the same answers.
 * Built by tools/listen/build-kernels.mjs. Needs nothing but clang.
 */
#include <wasm_simd128.h>
typedef float f;
#define OUT(name) __attribute__((export_name(name))) void

/* y += v * w */
static __attribute__((noinline)) void axpy(f *restrict y, const f *restrict w, f v, int n) {
  v128_t V = wasm_f32x4_splat(v);
#pragma clang loop unroll(disable)
  for (int o = 0; o < n; o += 4) wasm_v128_store(y + o, wasm_f32x4_add(wasm_v128_load(y + o), wasm_f32x4_mul(V, wasm_v128_load(w + o))));
}
OUT("relu") relu(f *y, int n) {
  v128_t z = wasm_f32x4_splat(0);
#pragma clang loop unroll(disable)
  for (int o = 0; o < n; o += 4) wasm_v128_store(y + o, wasm_f32x4_pmax(z, wasm_v128_load(y + o)));
}
static void copy(f *restrict y, const f *restrict x, int n) {
#pragma clang loop unroll(disable)
  for (int o = 0; o < n; o += 4) wasm_v128_store(y + o, wasm_v128_load(x + o));
}
static void plus(f *restrict y, const f *restrict a, const f *restrict b, int n) {
#pragma clang loop unroll(disable)
  for (int o = 0; o < n; o += 4) wasm_v128_store(y + o, wasm_f32x4_add(wasm_v128_load(a + o), wasm_v128_load(b + o)));
}
OUT("fill") fill(f *y, const f *b, int out, int m) { for (int j = 0; j < m; j++) copy(y + j * out, b, out); }
OUT("conv") conv(const f *x, const f *w, f *y, int inp, int out, int k, int n, int stride, int m) {
  int half = k >> 1;
  for (int j = 0; j < m; j++) {
    int c = j * stride - half;
    for (int b = c < 0 ? -c : 0; b < k && c + b < n; b++) for (int i = 0; i < inp; i++) {
      f v = x[(c + b) * inp + i];
      if (v != 0) axpy(y + j * out, w + (b * inp + i) * out, v, out);
    }
  }
}
OUT("gather") gather(const f *l, const f *w, const f *bias, const f *pos, f *x, const int *place, int places, int d, int h, int keys, int semis) {
  for (int k = 0; k < keys; k++) {
    f *y = x + k * h;
    plus(y, bias, pos + k * h, h);
    for (int p = 0; p < places; p++) {
      int s = k + 1 + place[p];
      if (s < 0 || s >= semis) continue;
      for (int i = 0; i < d; i++) { f u = l[s * d + i]; if (u != 0) axpy(y, w + (p * d + i) * h, u, h); }
    }
  }
  relu(x, keys * h);
}
OUT("shift") shift(const f *g, const f *w, f *y, int dk, int h, int keys) {
  for (int k = dk < 0 ? -dk : 0, e = dk > 0 ? keys - dk : keys; k < e; k++) {
    f *restrict a = y + k * h; const f *restrict b = g + (k + dk) * h;
#pragma clang loop unroll(disable)
    for (int c = 0; c < h; c += 4) wasm_v128_store(a + c, wasm_f32x4_add(wasm_v128_load(a + c), wasm_f32x4_mul(wasm_v128_load(w + c), wasm_v128_load(b + c))));
  }
}
OUT("mix") mix(const f *y, const f *x, f *to, const f *m, const f *b, const f *a, const f *ab, const f *z, const f *zb, f *mid, int h, int wide, int keys) {
  for (int k = 0; k < keys; k++) {
    copy(mid, ab, wide);
    for (int c = 0; c < h; c++) axpy(mid, a + c * wide, y[k * h + c] * m[c] + b[c], wide);
    plus(to + k * h, x + k * h, zb, h);
    for (int j = 0; j < wide; j++) if (mid[j] > 0) axpy(to + k * h, z + j * h, mid[j], h);
  }
}
