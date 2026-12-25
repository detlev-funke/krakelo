//! Trennbare Glockenkurve, siehe verwische() in js/rund.js.
use core::arch::wasm32::*;

#[inline(always)]
unsafe fn lies(p: *const f32) -> v128 {
    v128_load(p as *const v128)
}
#[inline(always)]
fn gleich(a: v128, b: v128) -> bool {
    !v128_any_true(v128_xor(a, b))
}
#[inline(always)]
fn dazu(s: v128, g: f32, a: v128, b: v128) -> v128 {
    f32x4_add(s, f32x4_mul(f32x4_splat(g), f32x4_add(a, b)))
}

/// Verwischt das Feld f (b × h) erst längs, dann quer. g: m + 1 Gewichte ab der Mitte. Rand: Wert der letzten Zelle.
/// t: b · h Zahlen Zwischenspeicher, z: b + 2m + 8 Zahlen und danach b / 4 + 1 Zähler
#[no_mangle]
pub unsafe extern "C" fn verwische(f: *mut f32, b: usize, h: usize, g: *const f32, m: usize, t: *mut f32, z: *mut f32) {
    let g = core::slice::from_raw_parts(g, m + 1);
    for y in 0..h {
        let (a, o) = (f.add(y * b), t.add(y * b));
        for i in 0..m {
            *z.add(i) = *a;
        }
        core::ptr::copy_nonoverlapping(a, z.add(m), b);
        for i in 0..m + 8 {
            *z.add(m + b + i) = *a.add(b - 1);
        }
        // Wo das ganze Fenster einen einzigen Wert hat, bleibt er stehen. Das ist meistens so, denn Farbflächen sind einfarbig
        let (mut lauf, mut wert) = (0, *z);
        for i in 0..2 * m {
            let n = *z.add(i);
            lauf = if n == wert { lauf + 1 } else { 0 };
            wert = n;
        }
        let mut x = 0;
        while x < b {
            let rechts = lies(z.add(x + 2 * m));
            lauf = if gleich(rechts, f32x4_splat(wert)) { lauf + 4 } else { 0 };
            wert = f32x4_extract_lane::<3>(rechts);
            let s = if lauf >= 2 * m + 4 {
                rechts
            } else {
                let c = z.add(x + m);
                let mut s = f32x4_mul(f32x4_splat(g[0]), lies(c));
                for (e, w) in g.iter().enumerate().skip(1) {
                    s = dazu(s, *w, lies(c.sub(e)), lies(c.add(e)));
                }
                s
            };
            setze(o.add(x), s, b - x);
            x += 4;
        }
    }
    // Quer in Streifen zu 16 Spalten, der Rest zu vieren
    let lauf = z as *mut u32;
    let mut x = 0;
    while x < b {
        *lauf.add(x / 4) = 0;
        x += 4;
    }
    let voll = b & !15;
    for y in 1 - m as isize..h as isize {
        let zeile = |y: isize| t.offset(y.clamp(0, h as isize - 1) * b as isize) as *const f32;
        let (neu, alt) = (zeile(y + m as isize), zeile(y + m as isize - 1));
        let streifen = |x: usize, viele: usize| {
            let hole = |p: *const f32, e: usize| if x + 4 * e + 4 <= b { lies(p.add(x + 4 * e)) } else { rest(p.add(x + 4 * e), b - x - 4 * e) };
            let mut anders = i32x4_splat(0);
            for e in 0..viele {
                anders = v128_or(anders, v128_xor(hole(neu, e), hole(alt, e)));
            }
            let l = if v128_any_true(anders) { 0 } else { *lauf.add(x / 4) + 1 };
            *lauf.add(x / 4) = l;
            if y < 0 {
                return;
            }
            let o = f.add(y as usize * b + x);
            if l as usize >= 2 * m {
                for e in 0..viele {
                    setze(o.add(4 * e), hole(neu, e), b - x - 4 * e);
                }
                return;
            }
            let mut s = [i32x4_splat(0); 4];
            let c = zeile(y);
            for (e, s) in s.iter_mut().enumerate().take(viele) {
                *s = f32x4_mul(f32x4_splat(g[0]), hole(c, e));
            }
            for (i, w) in g.iter().enumerate().skip(1) {
                let (p, q) = (zeile(y - i as isize), zeile(y + i as isize));
                for (e, s) in s.iter_mut().enumerate().take(viele) {
                    *s = dazu(*s, *w, hole(p, e), hole(q, e));
                }
            }
            for (e, s) in s.iter().enumerate().take(viele) {
                setze(o.add(4 * e), *s, b - x - 4 * e);
            }
        };
        let mut x = 0;
        while x < voll {
            streifen(x, 4);
            x += 16;
        }
        while x < b {
            streifen(x, 1);
            x += 4;
        }
    }
}

/// Zweimal gleitender Mittelwert über 2r + 1 Zellen je Richtung, siehe weich() in js/acryl.js. t: b · h Zahlen, z: b Zahlen
#[no_mangle]
pub unsafe extern "C" fn weich(f: *mut f32, b: usize, h: usize, r: usize, t: *mut f32, z: *mut f32) {
    let g = 1.0 / (2 * r + 1) as f32;
    let (r, bi, hi) = (r as isize, b as isize, h as isize);
    for _ in 0..2 {
        for y in 0..hi {
            let (a, o) = (f.offset(y * bi), t.offset(y * bi));
            let mut s = 0f64;
            for x in -r..=r {
                s += *a.offset(x.clamp(0, bi - 1)) as f64;
            }
            for x in 0..bi {
                *o.offset(x) = s as f32 * g;
                s += (*a.offset((x + r + 1).min(bi - 1)) - *a.offset((x - r).max(0))) as f64;
            }
        }
        let zeile = |y: isize| t.offset(y.clamp(0, hi - 1) * bi) as *const f32;
        for x in 0..b {
            *z.add(x) = 0.0;
        }
        for y in -r..=r {
            let a = zeile(y);
            for x in 0..b {
                *z.add(x) += *a.add(x);
            }
        }
        for y in 0..hi {
            let (o, dazu, weg) = (f.offset(y * bi), zeile(y + r + 1), zeile(y - r));
            for x in 0..b {
                *o.add(x) = *z.add(x) * g;
                *z.add(x) += *dazu.add(x) - *weg.add(x);
            }
        }
    }
}
unsafe fn rest(p: *const f32, n: usize) -> v128 {
    let mut a = [0f32; 4];
    for (i, v) in a.iter_mut().enumerate().take(n) {
        *v = *p.add(i);
    }
    lies(a.as_ptr())
}
#[inline(always)]
unsafe fn setze(o: *mut f32, s: v128, n: usize) {
    if n >= 4 {
        v128_store(o as *mut v128, s);
        return;
    }
    let mut a = [0f32; 4];
    v128_store(a.as_mut_ptr() as *mut v128, s);
    for (i, v) in a.iter().enumerate().take(n) {
        *o.add(i) = *v;
    }
}
