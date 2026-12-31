/* Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software - see LICENSE.
 * The inner loop of webcad/js/sparse-ldl.js (function dense) with two numbers at a time.
 * clang --target=wasm32 -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--export=front -Wl,--import-memory -Wl,-z,stack-size=16384 -Wl,--strip-all -o front.wasm front.c
 * The result stands as text in sparse-ldl.js. */
#include <wasm_simd128.h>
#define NB 32
#define LD(p) wasm_v128_load(p)
#define ADD(s, x, y) s = wasm_f64x2_add(s, wasm_f64x2_mul(x, y))
#define TAKE(p, s, t) wasm_v128_store(p, wasm_f64x2_sub(LD(p), wasm_f64x2_add(wasm_i64x2_shuffle(s, t, 0, 2), wasm_i64x2_shuffle(s, t, 1, 3))))
/* A: m x m, lower half in rows; the first p unknowns are taken out; sg: signs of the pivots; R: room for 2 x NB. Answers 1, or 0 when a pivot has the wrong sign */
int front(double *A, int m, int p, const double *sg, double *R) {
  for (int k0 = 0; k0 < p; k0 += NB) {
    int k1 = k0 + NB < p ? k0 + NB : p, w = k1 - k0;
    for (int i = k0; i < m; i++) {
      double *r = A + (long)i * m; int e = i < k1 ? i : k1;
      for (int j = k0; j < e; j++) { const double *q = A + (long)j * m; double s = r[j]; for (int k = k0; k < j; k++) s -= r[k] * sg[k] * q[k]; r[j] = s * q[j] * sg[j]; }
      if (i < k1) { double s = r[i]; for (int k = k0; k < i; k++) s -= r[k] * r[k] * sg[k]; s *= sg[i]; if (!(s > 0)) return 0; r[i] = 1 / __builtin_sqrt(s); }
    }
    int i = k1, v = w & ~1;
    for (; i < m; i += 2) {
      int two = i + 1 < m; double *a = A + (long)i * m, *b = two ? a + m : a, *P = R, *Q = R + NB; for (int k = 0; k < w; k++) { P[k] = a[k0 + k] * sg[k0 + k]; Q[k] = b[k0 + k] * sg[k0 + k]; }
      int j = k1; for (; j + 3 <= i; j += 4) {
        const double *c = A + (long)j * m + k0, *d = c + m, *e = d + m, *f = e + m; v128_t s0 = wasm_f64x2_splat(0), s1 = s0, s2 = s0, s3 = s0, t0 = s0, t1 = s0, t2 = s0, t3 = s0;
        for (int k = 0; k < v; k += 2) { v128_t x = LD(P + k), y = LD(Q + k), z = LD(c + k); ADD(s0, x, z); ADD(t0, y, z); z = LD(d + k); ADD(s1, x, z); ADD(t1, y, z); z = LD(e + k); ADD(s2, x, z); ADD(t2, y, z); z = LD(f + k); ADD(s3, x, z); ADD(t3, y, z); }
        if (v < w) { v128_t x = wasm_v128_load64_zero(P + v), y = wasm_v128_load64_zero(Q + v), z = wasm_v128_load64_zero(c + v); ADD(s0, x, z); ADD(t0, y, z); z = wasm_v128_load64_zero(d + v); ADD(s1, x, z); ADD(t1, y, z); z = wasm_v128_load64_zero(e + v); ADD(s2, x, z); ADD(t2, y, z); z = wasm_v128_load64_zero(f + v); ADD(s3, x, z); ADD(t3, y, z); }
        TAKE(a + j, s0, s1); TAKE(a + j + 2, s2, s3); if (two) { TAKE(b + j, t0, t1); TAKE(b + j + 2, t2, t3); }
      }
      for (; j <= i + two; j++) { const double *c = A + (long)j * m + k0; double s = 0, t = 0; for (int k = 0; k < w; k++) { s += P[k] * c[k]; t += Q[k] * c[k]; } if (j <= i) a[j] -= s; if (two) b[j] -= t; }
    }
  }
  return 1;
}
