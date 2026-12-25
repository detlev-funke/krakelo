//! Exponentialfunktion, Sinus und Kosinus für zwei Zahlen zugleich, auf etwa 13 Stellen genau.
use core::arch::wasm32::*;

#[inline(always)]
pub fn v(x: f64) -> v128 {
    f64x2_splat(x)
}
/// a * b + c
#[inline(always)]
pub fn ma(a: v128, b: v128, c: v128) -> v128 {
    f64x2_add(f64x2_mul(a, b), c)
}

/// e^x für -700 < x <= 0: 2^n mal Taylorreihe auf |r| <= ln(2)/2
#[inline(always)]
pub fn exp(x: v128) -> v128 {
    let n = f64x2_nearest(f64x2_mul(x, v(core::f64::consts::LOG2_E)));
    let r = f64x2_sub(f64x2_sub(x, f64x2_mul(n, v(6.931_471_803_691_238e-1))), f64x2_mul(n, v(1.908_214_929_270_587_7e-10)));
    let mut p = v(1.0 / 3_628_800.0);
    for c in [1.0 / 362_880.0, 1.0 / 40_320.0, 1.0 / 5_040.0, 1.0 / 720.0, 1.0 / 120.0, 1.0 / 24.0, 1.0 / 6.0, 0.5, 1.0, 1.0] {
        p = ma(p, r, v(c));
    }
    let e = i64x2_extend_low_i32x4(i32x4_trunc_sat_f64x2_zero(n));
    f64x2_mul(p, i64x2_shl(i64x2_add(e, i64x2_splat(1023)), 52))
}

/// (sin x, cos x), genau für |x| bis etwa 1e5
#[inline(always)]
pub fn sincos(x: v128) -> (v128, v128) {
    let n = f64x2_nearest(f64x2_mul(x, v(core::f64::consts::FRAC_2_PI)));
    let r = f64x2_sub(f64x2_sub(x, f64x2_mul(n, v(1.570_796_326_734_125_6))), f64x2_mul(n, v(6.077_100_506_506_192e-11)));
    let q = f64x2_mul(r, r);
    let mut s = v(1.589_690_995_211_55e-10);
    for c in [-2.505_076_025_340_686_3e-8, 2.755_731_370_707_006_8e-6, -1.984_126_982_985_795e-4, 8.333_333_333_322_49e-3, -1.666_666_666_666_663_2e-1] {
        s = ma(s, q, v(c));
    }
    let s = ma(f64x2_mul(s, q), r, r);
    let mut c = v(-1.135_964_755_778_819_5e-11);
    for d in [2.087_572_321_298_175e-9, -2.755_731_435_139_066_3e-7, 2.480_158_728_947_673e-5, -1.388_888_888_887_411e-3, 4.166_666_666_666_66e-2, -0.5, 1.0] {
        c = ma(c, q, v(d));
    }
    let k = i64x2_extend_low_i32x4(i32x4_trunc_sat_f64x2_zero(n));
    let tausch = i64x2_eq(v128_and(k, i64x2_splat(1)), i64x2_splat(1));
    let vs = i64x2_shl(v128_and(k, i64x2_splat(2)), 62);
    let vc = i64x2_shl(v128_and(i64x2_add(k, i64x2_splat(1)), i64x2_splat(2)), 62);
    (v128_xor(v128_bitselect(c, s, tausch), vs), v128_xor(v128_bitselect(s, c, tausch), vc))
}

/// e^x in einfacher Genauigkeit für vier Zahlen, x <= 0
#[inline(always)]
pub fn expf(x: v128) -> v128 {
    let x = f32x4_max(x, f32x4_splat(-80.0));
    let n = f32x4_nearest(f32x4_mul(x, f32x4_splat(core::f32::consts::LOG2_E)));
    let r = f32x4_sub(x, f32x4_mul(n, f32x4_splat(core::f32::consts::LN_2)));
    let mut p = f32x4_splat(1.0 / 120.0);
    for c in [1.0 / 24.0, 1.0 / 6.0, 0.5, 1.0, 1.0] {
        p = f32x4_add(f32x4_mul(p, r), f32x4_splat(c));
    }
    f32x4_mul(p, i32x4_shl(i32x4_add(i32x4_trunc_sat_f32x4(n), i32x4_splat(127)), 23))
}

#[inline(always)]
pub fn wurzel(x: f64) -> f64 {
    f64x2_extract_lane::<0>(f64x2_sqrt(v(x)))
}
/// Kleiner und größer als Vergleich, ohne Sonderfälle für NaN
#[inline(always)]
pub fn kl(a: f64, b: f64) -> f64 {
    if a < b { a } else { b }
}
#[inline(always)]
pub fn gr(a: f64, b: f64) -> f64 {
    if a > b { a } else { b }
}
