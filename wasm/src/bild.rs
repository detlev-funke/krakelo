//! Bilder fürs Vektorisieren vorbereiten, siehe prepare() in js/trace.js.
use crate::mathe::expf;
use core::arch::wasm32::*;

/// Rauschen glätten, ohne Kanten zu verwischen. bild: RGBA, b × h. r: Farbabstand, ab dem Nachbarn kaum noch zählen.
/// ebenen: vier Felder (rot, grün, blau, vorhanden) zu je (b + 10) · (h + 6) Zahlen, mit Nullen gefüllt
#[no_mangle]
pub unsafe extern "C" fn glaette(bild: *mut u8, b: usize, h: usize, r: f32, ebenen: *mut f32) {
    let (bb, n) = (b + 10, (b + 10) * (h + 6));
    for y in 0..h {
        for x in 0..b {
            let (i, j) = ((y * b + x) * 4, (y + 3) * bb + x + 3);
            for c in 0..3 {
                *ebenen.add(c * n + j) = *bild.add(i + c) as f32;
            }
            *ebenen.add(3 * n + j) = 1.0;
        }
    }
    // Nachbarn in einem Kreis, nach Entfernung gewichtet
    let mut um = [(0isize, 0f32); 25];
    let mut zahl = 0;
    for y in -3isize..=3 {
        for x in -3isize..=3 {
            let d = x * x + y * y;
            if d < 8 {
                um[zahl] = (y * bb as isize + x, f32x4_extract_lane::<0>(expf(f32x4_splat(-(d as f32) / 8.0))));
                zahl += 1;
            }
        }
    }
    let eng = f32x4_splat(-2.0 / (9.0 * r * r));
    let l = |c: usize, i: usize| v128_load(ebenen.add(c * n + i) as *const v128);
    for y in 0..h {
        let mut x = 0;
        while x < b {
            let i = (y + 3) * bb + x + 3;
            let (ro, gr, bl) = (l(0, i), l(1, i), l(2, i));
            let mut s = [f32x4_splat(0.0); 4];
            for (o, k) in &um[..zahl] {
                let j = (i as isize + o) as usize;
                let (a, c, e) = (l(0, j), l(1, j), l(2, j));
                let d = f32x4_add(f32x4_abs(f32x4_sub(a, ro)), f32x4_add(f32x4_abs(f32x4_sub(c, gr)), f32x4_abs(f32x4_sub(e, bl))));
                let g = f32x4_mul(f32x4_mul(expf(f32x4_mul(f32x4_mul(d, d), eng)), f32x4_splat(*k)), l(3, j));
                s[0] = f32x4_add(s[0], f32x4_mul(g, a));
                s[1] = f32x4_add(s[1], f32x4_mul(g, c));
                s[2] = f32x4_add(s[2], f32x4_mul(g, e));
                s[3] = f32x4_add(s[3], g);
            }
            for c in 0..3 {
                let mut a = [0i32; 4];
                v128_store(a.as_mut_ptr() as *mut v128, i32x4_trunc_sat_f32x4(f32x4_nearest(f32x4_div(s[c], s[3]))));
                for e in 0..(b - x).min(4) {
                    *bild.add((y * b + x + e) * 4 + c) = a[e] as u8;
                }
            }
            x += 4;
        }
    }
}

/// Pixel zwischen zwei deutlich verschiedenen Farben gehört zur ähnlicheren; feine Linien (beide Seiten gleich) bleiben.
/// von, nach: RGBA, b × h, beim Aufruf gleich, b mindestens 2d + 4. d: Abstand der verglichenen Nachbarn
#[no_mangle]
pub unsafe extern "C" fn kante(von: *const u8, nach: *mut u8, b: usize, h: usize, d: usize) {
    let rgb = u32x4_splat(0x00ff_ffff);
    let l = |i: usize| v128_load(von.add(i * 4) as *const v128);
    // Summe der Farbabstände je Bildpunkt
    let abstand = |a: v128, c: v128| {
        let e = v128_and(v128_or(u8x16_sub_sat(a, c), u8x16_sub_sat(c, a)), rgb);
        u32x4_extadd_pairwise_u16x8(u16x8_extadd_pairwise_u8x16(e))
    };
    let klar = i32x4_splat(90);
    for y in d..h.saturating_sub(d) {
        let mut x = d;
        while x < b - d {
            // Der letzte Block einer Zeile überlappt den vorletzten: Gelesen wird aus von, doppelt gerechnet schadet also nicht
            let i = y * b + x.min(b - d - 4);
            x += 4;
            let (mut best, mut a, mut c) = (klar, klar, klar);
            for e in [d, b * d, b * d + d, b * d - d] {
                let (p, q) = (l(i - e), l(i + e));
                let s = abstand(p, q);
                let m = i32x4_gt(s, best);
                best = v128_bitselect(s, best, m);
                a = v128_bitselect(p, a, m);
                c = v128_bitselect(q, c, m);
            }
            let p = l(i);
            let (da, db) = (abstand(p, a), abstand(p, c));
            let knapp = f32x4_le(f32x4_convert_i32x4(i32x4_add(da, db)), f32x4_mul(f32x4_convert_i32x4(best), f32x4_splat(1.35)));
            let q = v128_bitselect(a, c, i32x4_lt(da, db));
            let deckt = i32x4_ge(u32x4_shr(q, 24), i32x4_splat(128));
            let m = v128_and(v128_and(i32x4_gt(best, klar), knapp), v128_and(deckt, rgb));
            v128_store(nach.add(i * 4) as *mut v128, v128_bitselect(q, p, m));
        }
    }
}
