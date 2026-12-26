//! Acryl: Bildpunkte rückwärts durch die Handgriffe verfolgen.
use crate::mathe::*;
use core::arch::wasm32::*;

const LOCH: i32 = -2;

/// Ein Handgriff mit vorab berechneten Kehrwerten
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Griff {
    art: f64,
    x: f64,
    y: f64,
    u: f64,
    v: f64,
    r: f64,
    /// Art 1 und 2: 1/R², Art 3: 1/(Länge · W)
    i: f64,
    q: f64,
    /// Nur Fadenstück: Breite am Ende minus Anfang, vierfache Bogenhöhe, größter Abstand von der Sehne, Farbe
    dr: f64,
    g: f64,
    weit: f64,
    farbe: f64,
}

/// Zahlenfeld aus js/spur.js (8 je Handgriff) in Griffe umformen
unsafe fn lade(z: *const f64, n: usize, g: *mut Griff) {
    for e in 0..n {
        let p = |c: usize| *z.add(e * 8 + c);
        if p(0) >= 5.0 {
            let (u, v, r, dr, h) = (p(3) - p(1), p(4) - p(2), p(5), p(6) - p(5), p(7));
            let i = 1.0 / (u * u + v * v);
            let weit = gr(h, -h) + gr(r, p(6)) * wurzel(1.0 + 16.0 * h * h / (u * u + v * v));
            *g.add(e) = Griff { art: 5.0, x: p(1), y: p(2), u, v, r, i, q: wurzel(i), dr, g: 4.0 * h, weit, farbe: p(0) - 5.0 };
            continue;
        }
        let (art, a, b, c, d, f) = (p(0), p(1), p(2), p(3), p(4), p(5));
        let i = if art == 1.0 {
            1.0 / (f * f)
        } else if art == 2.0 {
            1.0 / (c * c)
        } else if art == 3.0 {
            let l = wurzel(a * a + b * b);
            1.0 / (if l > 0.0 { l } else { 1.0 }) / f
        } else {
            0.0
        };
        *g.add(e) = Griff { art, x: a, y: b, u: c, v: d, r: f, i, q: c * c, dr: 0.0, g: 0.0, weit: 0.0, farbe: 0.0 };
    }
}

/// Wie amFaden() in js/spur.js: 1 der Kreis liegt ganz außerhalb, -1 ganz darin, 0 weder noch
fn am_faden(o: &Griff, x: f64, y: f64, w: f64) -> i32 {
    let (a, b) = (x - o.x, y - o.y);
    let t = (a * o.u + b * o.v) * o.i;
    let c = kl(1.0, gr(0.0, t));
    let (dx, dy, m) = (a - c * o.u, b - c * o.v, o.weit + w);
    if dx * dx + dy * dy > m * m {
        return 1;
    }
    let r = kl(o.r, o.r + o.dr) - 1.4 * w;
    if r <= 0.0 || t != c {
        return 0;
    }
    let p = (b * o.u - a * o.v) * o.q - o.g * (c * (1.0 - c));
    if p * p < r * r { -1 } else { 0 }
}
/// Wie imFaden() in js/spur.js für zwei Punkte
#[inline(always)]
fn im_faden(o: &Griff, x: v128, y: v128) -> v128 {
    let (a, b) = (f64x2_sub(x, v(o.x)), f64x2_sub(y, v(o.y)));
    let t = f64x2_mul(ma(a, v(o.u), f64x2_mul(b, v(o.v))), v(o.i));
    let c = f64x2_min(v(1.0), f64x2_max(v(0.0), t));
    let r = ma(c, v(o.dr), v(o.r));
    let p = f64x2_sub(f64x2_mul(f64x2_sub(f64x2_mul(b, v(o.u)), f64x2_mul(a, v(o.v))), v(o.q)), f64x2_mul(v(o.g), f64x2_mul(c, f64x2_sub(v(1.0), c))));
    let e = f64x2_sub(t, c);
    let s = v128_and(f64x2_mul(v(o.g * o.q), f64x2_sub(v(1.0), f64x2_mul(v(2.0), c))), f64x2_eq(e, v(0.0)));
    f64x2_lt(ma(p, p, f64x2_div(f64x2_mul(e, e), v(o.i))), f64x2_mul(f64x2_mul(r, r), ma(s, s, v(1.0))))
}

/// Wie sieb() in js/spur.js: behält die Handgriffe, die Punkte im Rechteck berühren können. Reihenfolge: der letzte zuerst
unsafe fn sieb(g: *const Griff, von: *const u16, n: usize, b: [f64; 4], nach: *mut u16) -> usize {
    let [mut x0, mut y0, mut x1, mut y1] = b;
    let mut k = 0;
    for e in 0..n {
        let nr = *von.add(e);
        let o = &*g.add(nr as usize);
        if o.art == 5.0 {
            let (cx, cy) = ((x0 + x1) / 2.0, (y0 + y1) / 2.0);
            if am_faden(o, cx, cy, wurzel((x1 - cx) * (x1 - cx) + (y1 - cy) * (y1 - cy))) < 1 {
                *nach.add(k) = nr;
                k += 1;
            }
            continue;
        }
        if o.art == 3.0 {
            let (u, v, i, cx, cy) = (o.x, o.y, o.i, o.u, o.v);
            let (a, b, c, d) = ((x0 - cx) * v, (x1 - cx) * v, (y0 - cy) * u, (y1 - cy) * u);
            if (gr(a, b) - kl(c, d)) * i <= -1.0 || (kl(a, b) - gr(c, d)) * i >= 1.0 {
                continue;
            }
            *nach.add(k) = nr;
            k += 1;
            if u > 0.0 { x0 -= u } else { x1 -= u }
            if v > 0.0 { y0 -= v } else { y1 -= v }
            continue;
        }
        let (cx, cy) = (o.x, o.y);
        let (ax, bx, ay, by) = (x0 - cx, x1 - cx, y0 - cy, y1 - cy);
        let dx = if ax > 0.0 { ax } else if bx < 0.0 { -bx } else { 0.0 };
        let dy = if ay > 0.0 { ay } else if by < 0.0 { -by } else { 0.0 };
        let nah = dx * dx + dy * dy;
        if o.art == 1.0 {
            let r = 3.0 * o.r;
            if nah > r * r {
                continue;
            }
            *nach.add(k) = nr;
            k += 1;
            let (u, v) = (o.u, o.v);
            let g = 0.58 * wurzel(u * u + v * v);
            x0 = kl(x0, gr(x0, cx - r) - gr(0.0, u) - g);
            x1 = gr(x1, kl(x1, cx + r) + gr(0.0, -u) + g);
            y0 = kl(y0, gr(y0, cy - r) - gr(0.0, v) - g);
            y1 = gr(y1, kl(y1, cy + r) + gr(0.0, -v) + g);
            continue;
        }
        let r = o.u;
        let (fx, fy) = (gr(-ax, bx), gr(-ay, by));
        let weit = fx * fx + fy * fy;
        if o.art == 2.0 {
            if nah > 12.0 * r * r {
                continue;
            }
            *nach.add(k) = nr;
            k += 1;
            let t = 3.47 * r;
            let q = kl(wurzel(weit), t);
            let g = 0.43 * r * if o.v < 0.0 { -o.v } else { o.v };
            x0 = kl(x0, gr(cx - q, gr(x0, cx - t) - g));
            x1 = gr(x1, kl(cx + q, kl(x1, cx + t) + g));
            y0 = kl(y0, gr(cy - q, gr(y0, cy - t) - g));
            y1 = gr(y1, kl(cy + q, kl(y1, cy + t) + g));
            continue;
        }
        if o.art == 4.0 {
            if nah >= r * r {
                continue;
            }
            *nach.add(k) = nr;
            k += 1;
            if weit < r * r {
                return k;
            }
            continue;
        }
        *nach.add(k) = nr;
        k += 1;
        if weit < r * r * 0.999999 {
            return k;
        }
        let gross = wurzel(1.0 - (r * r) / weit);
        let klein = if nah > r * r { wurzel(1.0 - (r * r) / nah) } else { 0.0 };
        x0 = cx + ax * if ax < 0.0 { gross } else { klein };
        x1 = cx + bx * if bx > 0.0 { gross } else { klein };
        y0 = cy + ay * if ay < 0.0 { gross } else { klein };
        y1 = cy + by * if by > 0.0 { gross } else { klein };
    }
    k
}

/// Handgriffe je Kachel, zweistufig ausgesiebt: Spalten von 96 Zellen, darin Kacheln von 24
struct Sieb {
    g: *const Griff,
    n: usize,
    x0: f64,
    y0: f64,
    s: f64,
    alle: *mut u16,
    gross: *mut u16,
    klein: *mut u16,
    liste: *mut Griff,
    /// Kachel, für die gross und liste gerade gelten
    i: i32,
    j: i32,
    gi: i32,
    gj: i32,
    ng: usize,
    nk: usize,
}
const KACHEL: i32 = 24;
impl Sieb {
    /// platz: siehe platzbedarf()
    unsafe fn neu(z: *const f64, n: usize, x0: f64, y0: f64, s: f64, platz: *mut u8) -> Sieb {
        let g = platz as *mut Griff;
        lade(z, n, g);
        let liste = g.add(n + 1);
        let alle = liste.add(n + 1) as *mut u16;
        for e in 0..n {
            *alle.add(e) = (n - 1 - e) as u16;
        }
        Sieb { g, n, x0, y0, s, alle, gross: alle.add(n + 1), klein: alle.add(2 * n + 2), liste, i: -1, j: -1, gi: -1, gj: -1, ng: 0, nk: 0 }
    }
    unsafe fn feld(&self, x: i32, y: i32, g: i32) -> [f64; 4] {
        let r = 1.5 * self.s;
        let (a, b) = (self.x0 + x as f64 * self.s, self.y0 + y as f64 * self.s);
        [a - r, b - r, a + g as f64 * self.s + r, b + g as f64 * self.s + r]
    }
    /// Handgriffe für die Zelle (x, y), der älteste zuerst
    #[inline(always)]
    unsafe fn bei(&mut self, x: i32, y: i32) -> (*const Griff, i32) {
        if self.n < 6 {
            return (self.g, self.n as i32);
        }
        let (i, j) = (x / KACHEL, y / KACHEL);
        if i != self.i || j != self.j {
            self.wechsle(i, j);
        }
        (self.liste, self.nk as i32)
    }
    #[inline(never)]
    unsafe fn wechsle(&mut self, i: i32, j: i32) {
        let (gi, gj) = (i / 4, j / 4);
        if gi != self.gi || gj != self.gj {
            self.ng = sieb(self.g, self.alle, self.n, self.feld(gi * 4 * KACHEL, gj * 4 * KACHEL, 4 * KACHEL), self.gross);
            self.gi = gi;
            self.gj = gj;
        }
        self.nk = sieb(self.g, self.gross, self.ng, self.feld(i * KACHEL, j * KACHEL, KACHEL), self.klein);
        for e in 0..self.nk {
            *self.liste.add(e) = *self.g.add(*self.klein.add(self.nk - 1 - e) as usize);
        }
        self.i = i;
        self.j = j;
    }
}
/// Bytes, die Sieb für n Handgriffe braucht
#[no_mangle]
pub extern "C" fn platzbedarf(n: usize) -> usize {
    (n + 1) * (2 * core::mem::size_of::<Griff>() + 3 * 2) + 64
}

/// Punkte eines Paars, die nach einem Handgriff am Ort (x, y) landen, dorthin zurückgerechnet, wo sie davor lagen. Nur Art 1 bis 3
#[inline(always)]
unsafe fn schiebe(o: &Griff, x: v128, y: v128) -> (v128, v128) {
    if o.art == 1.0 {
        let (a, b) = (f64x2_sub(x, v(o.x)), f64x2_sub(y, v(o.y)));
        let q = f64x2_mul(ma(a, a, f64x2_mul(b, b)), v(o.i));
        let fern = f64x2_gt(q, v(9.0));
        if i64x2_all_true(fern) {
            return (x, y);
        }
        let g = v128_andnot(exp(f64x2_neg(f64x2_min(q, v(9.0)))), fern);
        let c = f64x2_mul(f64x2_mul(v(2.0), f64x2_sub(f64x2_mul(v(o.u), b), f64x2_mul(v(o.v), a))), v(o.i));
        return (f64x2_sub(x, f64x2_mul(g, f64x2_sub(v(o.u), f64x2_mul(b, c)))), f64x2_sub(y, f64x2_mul(g, ma(a, c, v(o.v)))));
    }
    if o.art == 2.0 {
        let (a, b) = (f64x2_sub(x, v(o.x)), f64x2_sub(y, v(o.y)));
        let q = f64x2_mul(ma(a, a, f64x2_mul(b, b)), v(o.i));
        let fern = f64x2_gt(q, v(12.0));
        if i64x2_all_true(fern) {
            return (x, y);
        }
        let (s, c) = sincos(f64x2_mul(v(-o.v), exp(f64x2_neg(f64x2_min(q, v(12.0))))));
        let nx = f64x2_add(v(o.x), f64x2_sub(f64x2_mul(a, c), f64x2_mul(b, s)));
        let ny = f64x2_add(v(o.y), f64x2_add(f64x2_mul(a, s), f64x2_mul(b, c)));
        return (v128_bitselect(x, nx, fern), v128_bitselect(y, ny, fern));
    }
    let q = f64x2_mul(f64x2_sub(f64x2_mul(f64x2_sub(x, v(o.u)), v(o.y)), f64x2_mul(f64x2_sub(y, v(o.v)), v(o.x))), v(o.i));
    let t = f64x2_max(f64x2_sub(v(1.0), f64x2_mul(q, q)), v(0.0));
    (f64x2_sub(x, f64x2_mul(v(o.x), t)), f64x2_sub(y, f64x2_mul(v(o.y), t)))
}

const PAARE: usize = 32;
/// Punktgruppe: bis zu 64 Punkte, die gemeinsam zurückverfolgt werden
struct Gruppe {
    x: [v128; PAARE],
    y: [v128; PAARE],
}
impl Gruppe {
    #[inline(always)]
    const fn neu() -> Gruppe {
        Gruppe { x: [f64x2(0.0, 0.0); PAARE], y: [f64x2(0.0, 0.0); PAARE] }
    }
    /// Verfolgt die ersten m Punkte durch die Handgriffe n-1 … 0. Farbe je Punkt nach aus: Nummer, -1 Papier oder LOCH
    #[inline(never)]
    unsafe fn verfolge(&mut self, g: *const Griff, n: i32, m: usize, aus: *mut i32) {
        let mut nr = [0u8; PAARE];
        let mut offen = [0u8; PAARE]; // je Punkt ein Bit
        let mut p = m.div_ceil(2);
        for e in 0..p {
            nr[e] = e as u8;
            offen[e] = 3;
        }
        for e in 0..m {
            *aus.add(e) = -1;
        }
        if m & 1 == 1 {
            offen[p - 1] = 1;
        }
        let mut i = n - 1;
        while i >= 0 && p > 0 {
            let o = &*g.add(i as usize);
            i -= 1;
            let faden = o.art == 5.0;
            if o.art != 0.0 && o.art != 4.0 && !faden {
                for e in 0..p {
                    let (x, y) = schiebe(o, self.x[e], self.y[e]);
                    self.x[e] = x;
                    self.y[e] = y;
                }
                continue;
            }
            let (loch, cx, cy, r2) = (o.art == 4.0, v(o.x), v(o.y), v(o.q));
            let mut e = 0;
            while e < p {
                let (a, b) = (f64x2_sub(self.x[e], cx), f64x2_sub(self.y[e], cy));
                let d = ma(a, a, f64x2_mul(b, b));
                let drin = i64x2_bitmask(if faden { im_faden(o, self.x[e], self.y[e]) } else { f64x2_lt(d, r2) }) & offen[e];
                if drin != 0 {
                    let farbe = if loch { LOCH } else if faden { o.farbe as i32 } else { o.v as i32 };
                    for c in 0..2 {
                        if drin >> c & 1 == 1 {
                            *aus.add(nr[e] as usize * 2 + c) = farbe;
                        }
                    }
                    offen[e] &= !drin;
                    if offen[e] == 0 {
                        p -= 1;
                        self.x[e] = self.x[p];
                        self.y[e] = self.y[p];
                        nr[e] = nr[p];
                        offen[e] = offen[p];
                        continue;
                    }
                }
                if !loch && !faden {
                    let s = f64x2_sqrt(f64x2_max(f64x2_sub(v(1.0), f64x2_div(r2, d)), v(0.0)));
                    self.x[e] = ma(a, s, cx);
                    self.y[e] = ma(b, s, cy);
                }
                e += 1;
            }
        }
    }
}

/// Ecken und Mitte eines Quadrats: (0,1), (2,3), (4,4)
#[derive(Clone, Copy)]
struct Fuenf {
    x: [v128; 3],
    y: [v128; 3],
}
impl Fuenf {
    #[inline(always)]
    fn mitte(&self) -> (f64, f64) {
        (f64x2_extract_lane::<0>(self.x[2]), f64x2_extract_lane::<0>(self.y[2]))
    }
    /// Größter Abstand einer Ecke von der Mitte, zum Quadrat
    #[inline(always)]
    fn weit(&self) -> f64 {
        let f = |e: usize| {
            let (a, b) = (f64x2_sub(self.x[e], self.x[2]), f64x2_sub(self.y[e], self.y[2]));
            ma(a, a, f64x2_mul(b, b))
        };
        let m = f64x2_pmax(f(0), f(1));
        gr(f64x2_extract_lane::<0>(m), f64x2_extract_lane::<1>(m))
    }
    /// Abweichung der Mitte vom Mittel der Ecken
    #[inline(always)]
    fn beule(&self) -> (f64, f64) {
        let f = |a: &[v128; 3]| {
            let s = f64x2_add(a[0], a[1]);
            f64x2_extract_lane::<0>(a[2]) - (f64x2_extract_lane::<0>(s) + f64x2_extract_lane::<1>(s)) / 4.0
        };
        (f(&self.x), f(&self.y))
    }
    /// Ort im Quadrat, 0 <= u, v <= 1
    #[inline(always)]
    fn ort(&self, (qx, qy): (f64, f64), a: v128, b: v128) -> (v128, v128) {
        let (a1, b1) = (f64x2_sub(v(1.0), a), f64x2_sub(v(1.0), b));
        let (p, q, r, s) = (f64x2_mul(a1, b1), f64x2_mul(a, b1), f64x2_mul(a1, b), f64x2_mul(a, b));
        let m = f64x2_mul(v(16.0), f64x2_mul(p, s));
        let f = |z: &[v128; 3], g: f64| {
            let e = |i: usize, l: usize| if l == 0 { i64x2_shuffle::<0, 0>(z[i], z[i]) } else { i64x2_shuffle::<1, 1>(z[i], z[i]) };
            ma(e(0, 0), p, ma(e(0, 1), q, ma(e(1, 0), r, ma(e(1, 1), s, f64x2_mul(v(g), m)))))
        };
        (f(&self.x, qx), f(&self.y, qy))
    }
    #[inline(always)]
    unsafe fn schiebe(&self, o: &Griff) -> Fuenf {
        let mut n = *self;
        for e in 0..3 {
            (n.x[e], n.y[e]) = schiebe(o, self.x[e], self.y[e]);
        }
        n
    }
    /// Durch einen Klecks, dessen Rand das Quadrat nicht schneidet
    #[inline(always)]
    fn klecks(&self, o: &Griff) -> Fuenf {
        let mut n = *self;
        for e in 0..3 {
            let (a, b) = (f64x2_sub(self.x[e], v(o.x)), f64x2_sub(self.y[e], v(o.y)));
            let s = f64x2_sqrt(f64x2_max(f64x2_sub(v(1.0), f64x2_div(v(o.q), ma(a, a, f64x2_mul(b, b)))), v(0.0)));
            n.x[e] = ma(a, s, v(o.x));
            n.y[e] = ma(b, s, v(o.y));
        }
        n
    }
}

struct Ziel {
    /// Farbe je Zelle: Nummer, -1 Papier, LOCH oder MISCH - i für die i-te Zelle mit einzelnen Proben
    id: *mut i32,
    mix: *mut i16,
    zahl: i32,
    b: i32,
    h: i32,
    viel: usize,
    gruppe: Gruppe,
    /// Proben im Quadrat, paarweise
    u: [v128; PAARE],
    v: [v128; PAARE],
}
const MISCH: i32 = -10;
impl Ziel {
    unsafe fn flaeche(&mut self, x: i32, y: i32, m: i32, f: i32) {
        for b in y..(y + m).min(self.h) {
            for a in x..(x + m).min(self.b) {
                *self.id.add((b * self.b + a) as usize) = f;
            }
        }
    }
}

/// Wie quadrate() in js/acryl.js: alle Zellen eines Quadrats aus m × m Zellen, geteilt nur, wo es nötig ist
unsafe fn quadrat(z: &mut Ziel, g: *const Griff, n: i32, mut q: Fuenf, x: i32, y: i32, m: i32) {
    if x >= z.b || y >= z.h {
        return;
    }
    let mut weit = wurzel(q.weit());
    let krumm = 0.012 / (m * m) as f64;
    let mut i = n - 1;
    while i >= 0 {
        let o = &*g.add(i as usize);
        let neu;
        if o.art == 5.0 {
            let (mx, my) = q.mitte();
            match am_faden(o, mx, my, weit * 1.05) {
                1 => {
                    i -= 1;
                    continue;
                }
                -1 => {
                    z.flaeche(x, y, m, o.farbe as i32);
                    return;
                }
                _ => break,
            }
        }
        if o.art == 3.0 {
            neu = q.schiebe(o);
        } else {
            let (mx, my) = q.mitte();
            let (a, b) = (mx - o.x, my - o.y);
            let d2 = a * a + b * b;
            if o.art == 1.0 {
                let g = 3.0 * o.r + weit;
                if d2 > g * g {
                    i -= 1;
                    continue;
                }
                // Ein Handgriff, der kleiner ist als das Quadrat, könnte zwischen den fünf Punkten durchrutschen
                if m > 1 && weit > o.r * 0.8 {
                    let t = gr(0.0, wurzel(d2) - weit) / o.r;
                    if f64x2_extract_lane::<0>(exp(v(-t * t))) * (o.u.max(-o.u) + o.v.max(-o.v)) * 1.9 > weit * 0.02 {
                        break;
                    }
                }
                neu = q.schiebe(o);
            } else if o.art == 2.0 {
                let g = 3.47 * o.u + weit;
                if m > 1 && weit > o.u * 0.5 && d2 < g * g {
                    break;
                }
                neu = q.schiebe(o);
            } else {
                let (r, d) = (o.u, wurzel(d2));
                if d + weit * 1.05 < r {
                    z.flaeche(x, y, m, if o.art == 4.0 { LOCH } else { o.v as i32 });
                    return;
                }
                if d - weit * 1.05 < r {
                    break;
                }
                if o.art == 4.0 {
                    i -= 1;
                    continue;
                }
                neu = q.klecks(o);
            }
        }
        let w = neu.weit();
        let (qx, qy) = neu.beule();
        if qx * qx + qy * qy > krumm * w {
            break;
        }
        weit = wurzel(w);
        q = neu;
        i -= 1;
    }
    if i < 0 {
        z.flaeche(x, y, m, -1);
        return;
    }
    let beule = q.beule();
    if m > 1 {
        let h = m >> 1;
        for k in 0..4 {
            let (a, b) = ((k & 1) as f64 / 2.0, (k >> 1) as f64 / 2.0);
            let ecken = f64x2(a, a + 0.5);
            let mut t = q;
            (t.x[0], t.y[0]) = q.ort(beule, ecken, v(b));
            (t.x[1], t.y[1]) = q.ort(beule, ecken, v(b + 0.5));
            (t.x[2], t.y[2]) = q.ort(beule, v(a + 0.25), v(b + 0.25));
            quadrat(z, g, i + 1, t, x + (k & 1) * h, y + (k >> 1) * h, h);
        }
        return;
    }
    let viel = z.viel;
    let mut art = [0i32; 2 * PAARE];
    for e in 0..viel.div_ceil(2) {
        (z.gruppe.x[e], z.gruppe.y[e]) = q.ort(beule, z.u[e], z.v[e]);
    }
    z.gruppe.verfolge(g, i + 1, viel, art.as_mut_ptr());
    let bunt = art[1..viel].iter().any(|a| *a != art[0]);
    if !bunt {
        z.flaeche(x, y, 1, art[0]);
        return;
    }
    let o = z.mix.add(z.zahl as usize * viel);
    for (e, a) in art[..viel].iter().enumerate() {
        *o.add(e) = *a as i16;
    }
    z.flaeche(x, y, 1, MISCH - z.zahl);
    z.zahl += 1;
}

/// Zellen des Rasters (x0 + x·s, y0 + y·s) in den Zeilen y1 … y2 und Spalten ax … bx, in Blöcken von 8 × 8 Zellen, alle Grenzen
/// Vielfache von 8. Blöcke im Rechteck e … be × e … he werden gerechnet (aussen = 0) oder ausgelassen (aussen = 1).
/// id bekommt die ganzen Zeilen, unberührte Zellen bleiben -1. Rückgabe: Zahl der gemischten Zellen in mix
#[no_mangle]
pub unsafe extern "C" fn zellen(z: *const f64, n: usize, x0: f64, y0: f64, s: f64, b: i32, h: i32, ax: i32, bx: i32, y1: i32, y2: i32, e: i32, be: i32, he: i32, aussen: i32, viel: usize, id: *mut i32, mix: *mut i16, platz: *mut u8) -> i32 {
    let mut nur = Sieb::neu(z, n, x0, y0, s, platz);
    // id und die Zeilennummern im Ziel zählen ab Zeile y1
    let mut ziel = Ziel { id, mix, zahl: 0, b, h: y2.min(h) - y1, viel, gruppe: Gruppe::neu(), u: [v(0.0); PAARE], v: [v(0.0); PAARE] };
    for i in 0..(b * ziel.h) as usize {
        *id.add(i) = -1;
    }
    // Proben im schrägen Gitter: Es trifft auch fast waagerechte und senkrechte Kanten gleichmäßig
    let schritt = if viel > 16 { 19 } else if viel > 8 { 7 } else { 3 };
    let t = viel as f64;
    for q in 0..viel / 2 {
        let f = |q: usize| ((q as f64 + 0.5) / t, ((q * schritt % viel) as f64 + 0.5) / t);
        let (a, c) = (f(2 * q), f(2 * q + 1));
        ziel.u[q] = f64x2(a.0, c.0);
        ziel.v[q] = f64x2(a.1, c.1);
    }
    let mut y = y1;
    while y < y2 {
        let mut x = ax;
        while x < bx {
            if (x >= e && y >= e && x < be && y < he) != (aussen != 0) {
                let (g, m) = nur.bei(x, y);
                let (a, c, k) = (x0 + x as f64 * s, y0 + y as f64 * s, 8.0 * s);
                let q = Fuenf { x: [f64x2(a, a + k), f64x2(a, a + k), v(a + 0.5 * k)], y: [v(c), v(c + k), v(c + 0.5 * k)] };
                quadrat(&mut ziel, g, m, q, x, y - y1, 8);
            }
            x += 8;
        }
        y += 8;
    }
    ziel.zahl
}

/// Farbe an den Punkten (x0 + x·d, y0 + y·d) für x < b und die Zeilen y1 … y2. aus: Nummer, -1 oder LOCH
#[no_mangle]
pub unsafe extern "C" fn raster(z: *const f64, n: usize, x0: f64, y0: f64, d: f64, b: i32, y1: i32, y2: i32, aus: *mut i16, platz: *mut u8) {
    let mut nur = Sieb::neu(z, n, x0, y0, d, platz);
    let mut p = Gruppe::neu();
    let mut art = [0i32; 2 * PAARE];
    let mut y = y1;
    // Blöcke von 8 × 8 Punkten liegen beisammen und nehmen meist denselben Weg
    while y < y2 {
        let h = (y2 - y).min(8 - y % 8);
        let mut x = 0;
        while x < b {
            let w = (b - x).min(8);
            let (g, m) = nur.bei(x, y);
            for j in 0..h {
                for i in 0..4 {
                    let e = (j * 4 + i) as usize;
                    p.x[e] = f64x2(x0 + (x + 2 * i) as f64 * d, x0 + (x + 2 * i + 1) as f64 * d);
                    p.y[e] = v(y0 + (y + j) as f64 * d);
                }
            }
            p.verfolge(g, m, h as usize * 8, art.as_mut_ptr());
            for j in 0..h {
                for i in 0..w {
                    *aus.add(((y - y1 + j) * b + x + i) as usize) = art[(j * 8 + i) as usize] as i16;
                }
            }
            x += 8;
        }
        y += h;
    }
}

/// Wie proben() in js/acryl.js für viele Bildpunkte: liste enthält Paare (x, y), nach Kacheln geordnet, h ist die Kante eines Bildpunkts.
/// art: 16 Farben je Bildpunkt, bunt: 1, wenn sie verschieden sind
#[no_mangle]
pub unsafe extern "C" fn proben(z: *const f64, n: usize, x0: f64, y0: f64, h: f64, liste: *const i32, zahl: usize, art: *mut i16, bunt: *mut u8, platz: *mut u8) {
    let mut nur = Sieb::neu(z, n, x0, y0, h, platz);
    let mut p = Gruppe::neu();
    let mut t = [0i32; 2 * PAARE];
    for c in 0..zahl {
        let (x, y) = (*liste.add(2 * c), *liste.add(2 * c + 1));
        let (g, m) = nur.bei(x, y);
        let (a, b) = (x0 + x as f64 * h, y0 + y as f64 * h);
        let (l, r) = (0.125 * h, 0.875 * h);
        let ganz = einzeln(g, m, Fuenf { x: [f64x2(a + l, a + r), f64x2(a + l, a + r), v(a + 0.5 * h)], y: [v(b + l), v(b + r), v(b + 0.5 * h)] }, h, &mut p, t.as_mut_ptr());
        let o = art.add(16 * c);
        let mut viele = 0;
        for e in 0..16 {
            let f = if ganz { t[0] } else { t[e] };
            *o.add(e) = f as i16;
            viele |= (f != t[0]) as u8;
        }
        *bunt.add(c) = viele;
    }
}
/// true: Der ganze Bildpunkt hat die Farbe t[0]. Sonst stehen 16 Proben in t
unsafe fn einzeln(g: *const Griff, n: i32, mut q: Fuenf, h: f64, p: &mut Gruppe, t: *mut i32) -> bool {
    let mut weit = 0.54 * h;
    let mut i = n - 1;
    while i >= 0 {
        let o = &*g.add(i as usize);
        if o.art == 5.0 {
            let (mx, my) = q.mitte();
            match am_faden(o, mx, my, weit * 1.3) {
                1 => {
                    i -= 1;
                    continue;
                }
                -1 => {
                    *t = o.farbe as i32;
                    return true;
                }
                _ => {
                    i += 1;
                    break;
                }
            }
        }
        if o.art == 3.0 || o.art == 2.0 {
            q = q.schiebe(o);
        } else {
            let (mx, my) = q.mitte();
            let (a, b) = (mx - o.x, my - o.y);
            let d2 = a * a + b * b;
            if o.art == 1.0 {
                let r = 3.0 * o.r + weit;
                if d2 > r * r {
                    i -= 1;
                    continue;
                }
                q = q.schiebe(o);
            } else {
                let (r, d) = (o.u, wurzel(d2));
                if d + weit * 1.3 < r {
                    *t = if o.art == 4.0 { LOCH } else { o.v as i32 };
                    return true;
                }
                if d - weit * 1.5 < r {
                    i += 1;
                    break;
                }
                if o.art == 4.0 {
                    i -= 1;
                    continue;
                }
                q = q.klecks(o);
            }
        }
        let w = q.weit();
        let (qx, qy) = q.beule();
        if qx * qx + qy * qy > 0.003 * w {
            break;
        }
        weit = wurzel(w);
        i -= 1;
    }
    if i < 0 {
        *t = -1;
        return true;
    }
    let beule = q.beule();
    let (dx, dy) = (f64x2_extract_lane::<1>(q.x[1]) - f64x2_extract_lane::<0>(q.x[0]), f64x2_extract_lane::<1>(q.y[1]) - f64x2_extract_lane::<0>(q.y[0]));
    // Hier liegen Schlieren viel feiner als ein Bildpunkt: acht Proben im Schachbrett genügen
    let halb = dx * dx + dy * dy > 144.0 * h * h;
    let mut w = [0usize; 16];
    let mut m = 0;
    for e in 0..16usize {
        if !(halb && (e ^ (e >> 2)) & 1 == 1) {
            w[m] = e;
            m += 1;
        }
    }
    for e in 0..m / 2 {
        let (a, b) = (w[2 * e], w[2 * e + 1]);
        let f = |a: usize, b: usize| f64x2(a as f64 / 3.0, b as f64 / 3.0);
        (p.x[e], p.y[e]) = q.ort(beule, f(a & 3, b & 3), f(a >> 2, b >> 2));
    }
    let mut r = [0i32; 16];
    p.verfolge(g, i, m, r.as_mut_ptr());
    for e in 0..m {
        *t.add(w[e]) = r[e];
        if halb {
            *t.add(w[e] ^ 1) = r[e];
        }
    }
    false
}
