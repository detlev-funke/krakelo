//! Nasse Farbe: ein Zeitschritt wie schritt() in js/nass.js, vier Zellen zugleich.
use core::arch::wasm32::*;

const EPS: f32 = 1e-4;
const BLOCK: u8 = 255;

#[inline(always)]
fn v(x: f32) -> v128 {
    f32x4_splat(x)
}
#[inline(always)]
unsafe fn l(p: *const f32, i: usize) -> v128 {
    v128_load(p.add(i) as *const v128)
}
#[inline(always)]
unsafe fn s(p: *mut f32, i: usize, x: v128) {
    v128_store(p.add(i) as *mut v128, x)
}
#[inline(always)]
fn wahl(m: v128, a: v128, b: v128) -> v128 {
    v128_bitselect(a, b, m)
}
#[inline(always)]
fn plus(a: v128, b: v128) -> v128 {
    f32x4_add(a, b)
}
#[inline(always)]
fn minus(a: v128, b: v128) -> v128 {
    f32x4_sub(a, b)
}
#[inline(always)]
fn mal(a: v128, b: v128) -> v128 {
    f32x4_mul(a, b)
}
#[inline(always)]
fn kl(a: v128, b: v128) -> v128 {
    f32x4_pmin(a, b)
}
#[inline(always)]
fn gr(a: v128, b: v128) -> v128 {
    f32x4_pmax(a, b)
}

/// Verhalten der Unterlage, Reihenfolge wie in js/kern.js
#[repr(C)]
pub struct Art {
    saugt: f32,
    kapillar: f32,
    faser: f32,
    relief: f32,
    haftet: f32,
    fluss: f32,
    diffusion: f32,
    rand: f32,
    film: f32,
    saum: f32,
    verdunstung: f32,
    trocken: f32,
    neigung: f32,
}

/// Hilfsfelder: je Kante (rechts, unten) ob sie offen ist, Wasser- und Kapillarfluss, deren Anteile, der Farbfluss, dann offene Ränder
const HILF: usize = 13;

struct Gitter {
    felder: *mut f32,
    /// Abstand der Felder und Lage der Zelle 0 darin, beides Vielfache von 4
    weite: usize,
    ab: usize,
    on: *mut u8,
    nx: usize,
    k: usize,
    stoffe: *const f32,
    /// Blöcke zu vier Zellen, in denen etwas zu rechnen ist, und ob ein Block schon in der Liste steht
    bloecke: *mut u32,
    zahl: usize,
    drin: *mut u8,
    neu: *mut i32,
    neuzahl: i32,
}

/// Bytes hinter on für nass()
#[no_mangle]
pub extern "C" fn nassplatz(n: usize) -> usize {
    (n / 4 + 1) * 5 + 16
}
#[no_mangle]
pub extern "C" fn nassfelder(k: usize) -> usize {
    4 + 2 * k + HILF
}

/// Bis zu zahl Schritte auf n Zellen, nx je Zeile. felder: w, s, h, c, dann je Farbstoff q und d, dann die Hilfsfelder, je weite Zahlen,
/// Zelle 0 liegt bei ab; davor und dahinter ist Platz für mindestens eine Zeile. stoffe: je Farbstoff korn, haft, fein.
/// neu: Nummern der dazugekommenen Zellen, neuzahl deren Anzahl. Rückgabe: gerechnete Schritte, dazu 65536, wenn noch etwas nass ist
#[no_mangle]
pub unsafe extern "C" fn nass(felder: *mut f32, weite: usize, ab: usize, on: *mut u8, nx: usize, n: usize, k: usize, stoffe: *const f32, a: *const Art, zahl: i32, neu: *mut i32, neuzahl: *mut i32, platz: *mut u8) -> i32 {
    let a = &*a;
    let bloecke = platz as *mut u32;
    let mut g = Gitter { felder, weite, ab, on, nx, k, stoffe, bloecke, zahl: 0, drin: bloecke.add(n / 4 + 1) as *mut u8, neu, neuzahl: 0 };
    for i in 0..4 + 2 * k {
        core::ptr::write_bytes(felder.add(i * weite), 0, ab);
        core::ptr::write_bytes(felder.add(i * weite + ab + n), 0, weite - ab - n);
    }
    core::ptr::write_bytes(felder.add((4 + 2 * k) * weite), 0, HILF * weite);
    let (frei0, frei1) = (g.hilf(0), g.hilf(1));
    let m = |b: bool| f32::from_bits(if b { u32::MAX } else { 0 });
    for i in 0..n {
        let hier = *on.add(i) != BLOCK;
        *frei0.add(i) = m(hier && i + 1 < n && *on.add(i + 1) != BLOCK);
        *frei1.add(i) = m(hier && i + nx < n && *on.add(i + nx) != BLOCK);
    }
    for b in 0..n.div_ceil(4) {
        let hat = (4 * b..(4 * b + 4).min(n)).any(|i| matches!(*on.add(i), 1 | 2));
        *g.drin.add(b) = hat as u8;
        if hat {
            *bloecke.add(g.zahl) = 4 * b as u32;
            g.zahl += 1;
        }
    }
    let mut fertig = 0;
    let mut nass = true;
    while fertig < zahl && nass {
        nass = g.schritt(a);
        fertig += 1;
    }
    *neuzahl = g.neuzahl;
    fertig + if nass { 65536 } else { 0 }
}

impl Gitter {
    #[inline(always)]
    unsafe fn feld(&self, i: usize) -> *mut f32 {
        self.felder.add(i * self.weite + self.ab)
    }
    #[inline(always)]
    unsafe fn hilf(&self, i: usize) -> *mut f32 {
        self.feld(4 + 2 * self.k + i)
    }

    /// 1. Wasser zwischen Nachbarn: auf der Oberfläche strömt es, in den Fasern wird es gesaugt
    #[inline(always)]
    unsafe fn stroeme<const SAUGT: bool>(&self, a: &Art, kante: usize, liste: &[u32]) {
        let (w, st, h, c) = (self.feld(0), self.feld(1), self.feld(2), self.feld(3));
        let dj = if kante == 0 { 1 } else { self.nx };
        let (frei, fw, fs, anteil, saug) = (self.hilf(kante), self.hilf(2 + kante), self.hilf(4 + kante), self.hilf(6 + kante), self.hilf(8 + kante));
        let (null, eins, eps) = (v(0.0), v(1.0), v(EPS));
        let neigung = v(if kante == 1 { a.neigung } else { 0.0 });
        for i in liste {
            let i = *i as usize;
            let j = i + dj;
            let (wi, wj, si, sj) = (l(w, i), l(w, j), l(st, i), l(st, j));
            let m = v128_and(l(frei, i), f32x4_ge(gr(gr(wi, wj), gr(si, sj)), eps));
            if !v128_any_true(m) {
                for p in [fw, fs, anteil, saug] {
                    s(p, i, null);
                }
                continue;
            }
            let (ci, cj) = (l(c, i), l(c, j));
            let (mut f, mut t) = (null, null);
            if v128_any_true(f32x4_gt(gr(wi, wj), eps)) {
                let d = plus(plus(minus(wi, wj), mal(minus(l(h, i), l(h, j)), v(a.relief))), neigung);
                let vor = f32x4_gt(d, null);
                let (wa, wb, sa, sb, cb) = (wahl(vor, wi, wj), wahl(vor, wj, wi), wahl(vor, si, sj), wahl(vor, sj, si), wahl(vor, cj, ci));
                // Haftrand: Auf Trockenes tritt Wasser erst über, wenn es hoch genug steht; feuchtes Papier lässt es laufen
                let voll = kl(eins, mal(f32x4_div(sb, wahl(f32x4_eq(cb, null), eins, cb)), v(1.25)));
                let halt = v128_andnot(mal(v(a.rand), minus(eins, voll)), f32x4_gt(wb, v(0.012)));
                // Dünne Wasserfilme sind zäh und strömen kaum noch
                let zaeh = kl(eins, mal(wa, v(1.0 / a.film)));
                let g = kl(mal(mal(f32x4_abs(d), v(a.fluss)), zaeh), mal(minus(wa, halt), v(0.2)));
                let g = v128_and(g, v128_and(m, v128_and(f32x4_gt(wa, eps), f32x4_gt(g, null))));
                let vz = v128_andnot(v(-0.0), vor);
                f = v128_xor(g, vz);
                t = v128_xor(f32x4_div(g, gr(plus(wa, mal(sa, v(0.3))), v(1e-30))), vz);
            }
            s(fw, i, f);
            s(anteil, i, t);
            if !SAUGT {
                continue;
            }
            let d = minus(si, sj);
            let vor = f32x4_gt(d, null);
            let (sa, sb, ca, cb, wa) = (wahl(vor, si, sj), wahl(vor, sj, si), wahl(vor, ci, cj), wahl(vor, cj, ci), wahl(vor, wi, wj));
            // Fasern geben erst ab einer Restfeuchte weiter: die Front bleibt irgendwann stehen
            let rest = mal(ca, v(0.3));
            let leit = plus(v(0.12), mal(mal(mal(v(a.faser), ca), cb), v(4.0)));
            let f = kl(kl(mal(mal(f32x4_abs(d), v(a.kapillar)), leit), mal(minus(sa, rest), v(0.24))), minus(cb, sb));
            let f = v128_and(f, v128_and(m, v128_and(f32x4_gt(sa, rest), f32x4_gt(f, null))));
            let vz = v128_andnot(v(-0.0), vor);
            s(fs, i, v128_xor(f, vz));
            let t = kl(v(0.1), mal(f32x4_div(f, gr(plus(wa, sa), v(1e-30))), v(1.1)));
            s(saug, i, v128_xor(t, vz));
        }
    }

    /// 2. Pigment zieht mit und diffundiert. q bekommt gleich den neuen Stand, abgelagert wird erst mit dem neuen Wasser
    #[inline(always)]
    unsafe fn ziehe(&self, a: &Art, e: usize, liste: &[u32]) {
        let (w, q) = (self.feld(0), self.feld(4 + 2 * e));
        let null = v(0.0);
        let fein = *self.stoffe.add(3 * e + 2);
        let mm = v(a.diffusion * (0.5 + fein));
        for kante in 0..2 {
            let dj = if kante == 0 { 1 } else { self.nx };
            let (frei, anteil, saug, p) = (self.hilf(kante), self.hilf(6 + kante), self.hilf(8 + kante), self.hilf(10 + kante));
            for i in liste {
                let i = *i as usize;
                let (qa, qb) = (l(q, i), l(q, i + dj));
                if !v128_any_true(v128_or(qa, qb)) {
                    s(p, i, null);
                    continue;
                }
                let (f, g) = (l(anteil, i), mal(l(saug, i), v(fein)));
                let x = kl(l(w, i), l(w, i + dj));
                let diff = v128_and(mal(mal(minus(qa, qb), mm), kl(v(1.0), mal(x, v(8.0)))), v128_and(l(frei, i), f32x4_gt(x, v(0.01))));
                s(p, i, plus(plus(mal(f, wahl(f32x4_gt(f, null), qa, qb)), mal(g, wahl(f32x4_gt(g, null), qa, qb))), diff));
            }
        }
        for i in liste {
            let i = *i as usize;
            s(q, i, plus(l(q, i), self.zufluss(10, i)));
        }
    }
    /// Was über die vier Kanten in die Zellen fließt, aus den Hilfsfeldern f und f + 1
    #[inline(always)]
    unsafe fn zufluss(&self, f: usize, i: usize) -> v128 {
        let (p0, p1) = (self.hilf(f), self.hilf(f + 1));
        plus(minus(l(p0.sub(1), i), l(p0, i)), minus(l(p1.sub(self.nx), i), l(p1, i)))
    }

    unsafe fn schritt(&mut self, a: &Art) -> bool {
        let liste = core::slice::from_raw_parts(self.bloecke, self.zahl);
        for kante in 0..2 {
            if a.kapillar > 0.0 {
                self.stroeme::<true>(a, kante, liste);
            } else {
                self.stroeme::<false>(a, kante, liste);
            }
        }
        for e in 0..self.k {
            self.ziehe(a, e, liste);
        }
        let (w, st, h, c, offen) = (self.feld(0), self.feld(1), self.feld(2), self.feld(3), self.hilf(12));
        let (null, eins, eps) = (v(0.0), v(1.0), v(EPS));
        // 3. Wasser je Zelle: einsickern und verdunsten. Offene Ränder zählen nach dem Stand vor diesem Schritt.
        //    Dort verdunstet mehr: Das nachströmende Wasser trägt Pigment zum Rand (dunkler Saum)
        for i in liste {
            let i = *i as usize;
            let t = mal(l(c, i), v(0.55));
            let leer = |o: isize| v128_and(eins, v128_and(f32x4_lt(l(w.offset(o), i), eps), f32x4_le(l(st.offset(o), i), t)));
            let x = self.nx as isize;
            s(offen, i, plus(plus(leer(-1), leer(1)), plus(leer(-x), leer(x))));
        }
        let mut nass = false;
        for i in liste {
            let i = *i as usize;
            let (wi, si, ci) = (l(w, i), l(st, i), l(c, i));
            let (dw, ds) = (self.zufluss(2, i), self.zufluss(4, i));
            if !v128_any_true(v128_or(v128_or(wi, si), v128_or(dw, ds))) {
                continue;
            }
            let w0 = gr(null, plus(wi, dw));
            let s0 = plus(si, ds);
            let feucht = f32x4_gt(w0, eps);
            let sick = if a.saugt > 0.0 { gr(null, kl(w0, mal(mal(v(a.saugt), minus(ci, s0)), v(0.5)))) } else { null };
            let weg = mal(v(a.verdunstung), plus(eins, mal(v(a.saum), l(offen, i))));
            let w1 = wahl(feucht, gr(null, minus(minus(w0, sick), weg)), w0);
            let s1 = wahl(feucht, plus(s0, sick), wahl(f32x4_gt(s0, null), gr(null, minus(s0, v(a.trocken))), s0));
            s(w, i, w1);
            s(st, i, s1);
            let da = f32x4_gt(plus(w1, s1), eps);
            // Unter dieser Restfeuchte bewegt sich nichts mehr
            nass |= v128_any_true(v128_and(da, v128_or(f32x4_gt(w1, eps), f32x4_gt(s1, mal(ci, v(0.36))))));
            let da = i32x4_bitmask(da);
            if da != 0 && (self.on.add(i) as *const u32).read_unaligned() != 0x0202_0202 {
                for e in 0..4 {
                    if da >> e & 1 == 1 && *self.on.add(i + e) == 1 {
                        self.wach(i + e);
                    }
                }
            }
        }
        // 4. Ablagern und wieder anlösen
        for e in 0..self.k {
            let (q, d) = (self.feld(4 + 2 * e), self.feld(5 + 2 * e));
            let (korn, haft) = (*self.stoffe.add(3 * e), *self.stoffe.add(3 * e + 1));
            for i in liste {
                let i = *i as usize;
                let (p, wi) = (l(q, i), l(w, i));
                let tief = f32x4_gt(wi, v(0.02));
                if !v128_any_true(v128_or(p, tief)) {
                    continue;
                }
                let (dd, si) = (l(d, i), l(st, i));
                let (ab, auf);
                if a.haftet != 0.0 {
                    // Schwere, körnige Pigmente sinken in die Täler, feine haften sofort an der Faser
                    let tal = minus(eins, mal(v(2.0), l(h, i)));
                    let sinkt = plus(v(0.0035 + 0.005 * haft), mal(v(0.011 * korn), gr(null, plus(v(0.1), mal(v(1.5), tal)))));
                    ab = mal(p, kl(v(0.5), mal(sinkt, wahl(tief, eins, v(5.0)))));
                    auf = v128_and(tief, mal(mal(mal(dd, v(0.03 * (1.0 - haft))), kl(eins, mal(wi, v(1.6)))), minus(eins, mal(v(0.8 * korn), gr(null, tal)))));
                } else {
                    ab = v128_andnot(mal(p, v(0.3)), tief);
                    auf = v128_and(tief, mal(dd, v(0.35)));
                }
                let trocken = f32x4_le(plus(wi, si), eps);
                // Verschwindend kleine Zahlen rechnen Prozessoren sehr langsam
                let nichts = v128_and(f32x4_lt(p, v(1e-7)), f32x4_le(dd, null));
                s(q, i, v128_andnot(v128_andnot(plus(minus(p, ab), auf), trocken), nichts));
                s(d, i, wahl(nichts, dd, wahl(trocken, plus(dd, p), minus(plus(dd, ab), auf))));
            }
        }
        nass
    }

    /// Zelle als nass melden: sie und ihre Nachbarn werden ab dem nächsten Schritt gerechnet
    unsafe fn wach(&mut self, i: usize) {
        *self.on.add(i) = 2;
        for j in [i - 1, i + 1, i - self.nx, i + self.nx] {
            if *self.on.add(j) != 0 {
                continue;
            }
            *self.on.add(j) = 1;
            *self.neu.add(self.neuzahl as usize) = j as i32;
            self.neuzahl += 1;
            if *self.drin.add(j / 4) == 0 {
                *self.drin.add(j / 4) = 1;
                *self.bloecke.add(self.zahl) = (j & !3) as u32;
                self.zahl += 1;
            }
        }
    }
}

/// Pinselabdrücke eines Strichs in ein Fenster von b × h Zellen setzen, siehe auftragen() in js/aquarell.js. Je Abdruck sechs Zahlen:
/// Mitte x, y, Radius, Zahn des Papiers, Stärke, Weg. rau: Unregelmäßigkeit des Rands je Zelle, papier: Höhe je Zelle.
/// Ergebnis je Zelle: größte Deckung und der Weg, bei dem sie entstand.
#[no_mangle]
pub unsafe extern "C" fn auftrag(st: *const f32, n: usize, b: usize, h: usize, rau: *const f32, papier: *const f32, deck: *mut f32, stand: *mut f32) {
    let vier = f32x4(0.0, 1.0, 2.0, 3.0);
    for i in 0..n {
        let p = st.add(i * 6);
        let (cx, cy, r, zahn, kraft, weg) = (*p, *p.add(1), *p.add(2), *p.add(3), *p.add(4), *p.add(5));
        let ganz = r * 1.081;
        let y0 = (cy - r - 1.0).max(0.0) as usize;
        let y1 = (cy + r + 2.0).max(0.0).min(h as f32) as usize;
        for y in y0..y1 {
            let dy = y as f32 - cy;
            let rest = ganz * ganz - dy * dy;
            if rest <= 0.0 {
                continue;
            }
            let halb = f32x4_extract_lane::<0>(f32x4_sqrt(v(rest))).min(r + 1.0);
            let mut x = (cx - halb).max(0.0) as usize;
            let x1 = (cx + halb + 1.0).max(0.0).min(b as f32) as usize;
            while x < x1 {
                let j = y * b + x;
                let dx = minus(plus(v(x as f32), vier), v(cx));
                let g = minus(mal(v(r), l(rau, j)), f32x4_sqrt(plus(mal(dx, dx), v(dy * dy))));
                let mut f = kl(v(1.0), mal(g, v(1.0 / 1.6)));
                if zahn > 0.0 {
                    f = mal(f, gr(v(0.0), kl(v(1.0), plus(mal(minus(l(papier, j), v(zahn)), v(7.0)), v(0.5)))));
                }
                let t = mal(f, v(kraft));
                let alt = l(deck, j);
                // Hinter dem Ende der Zeile nichts anfassen
                let innen = f32x4_lt(plus(v(x as f32), vier), v(x1 as f32));
                let m = v128_and(v128_and(f32x4_gt(g, v(0.0)), innen), v128_and(f32x4_gt(f, v(0.01)), f32x4_gt(t, alt)));
                if v128_any_true(m) {
                    s(deck, j, wahl(m, t, alt));
                    s(stand, j, wahl(m, v(weg), l(stand, j)));
                }
                x += 4;
            }
        }
    }
}
