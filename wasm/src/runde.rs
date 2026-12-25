//! Krümmungsradius: Anteile verwischen, dünne Ausläufer behandeln und je Zelle entscheiden, siehe Schritt 3 in js/rund.js.
use crate::glocke::verwische;
use core::arch::wasm32::*;

/// So groß muss der Anteil sein, damit eine Stelle für sich allein bestehen bleibt, und ab hier gilt sie als knapp
const KLAR: f64 = 0.68;
const KNAPP: f64 = 0.38;

/// Bytes für die Hilfsfelder von runde() bei n Zellen und b Zellen je Zeile
#[no_mangle]
pub extern "C" fn rundplatz(n: usize, b: usize) -> usize {
    n * (4 + 1 + 8) + (b + 512) * 4 + 64
}

/// f: c Felder mit den Anteilen der Farben, danach die Deckung (wird zum Anteil des Papiers), je b · h Zahlen. g, m: Glockenkurve der
/// Farben, g2, m2: die des Wulstes. halt, frei, steil: siehe rund.js. wulst, rein, klasse: je b · h Ausgaben
#[no_mangle]
pub unsafe extern "C" fn runde(f: *mut f32, c: usize, b: usize, h: usize, g: *const f32, m: usize, g2: *const f32, m2: usize, halt: i32, frei: i32, steil: f32, wulst: *mut f32, rein: *mut i16, klasse: *mut i16, platz: *mut u8) {
    let n = b * h;
    let feld = |l: usize| f.add(l * n);
    let t = platz as *mut f32;
    let reihe = t.add(n) as *mut i32;
    let marke = reihe.add(2 * n) as *mut u8;
    let z = marke.add((n + 15) & !15) as *mut f32;
    let papier = feld(c);
    for j in 0..n {
        *papier.add(j) = 1.0 - *papier.add(j);
    }
    for l in 0..=c {
        verwische(feld(l), b, h, g, m, t, z);
    }
    for l in 0..=c {
        auslaeufer(f, c, n, b, h, l, halt, frei, marke, reihe);
    }
    entscheide(f, c, n, steil, wulst, rein, klasse);
    verwische(wulst, b, h, g2, m2, t, z);
}

/// Ein Faden an der Grenze des Erlaubten zerfiele in einzelne Striche. Knappe Mehrheiten gelten deshalb nur in der Nähe einer
/// klaren derselben Farbe, wenn beide zusammenhängen. Mit dem Abstand laufen sie spitz aus
unsafe fn auslaeufer(f: *mut f32, c: usize, n: usize, b: usize, h: usize, l: usize, halt: i32, frei: i32, marke: *mut u8, reihe: *mut i32) {
    let hier = f.add(l * n);
    let mut knapp = false;
    for j in 0..n {
        let v = *hier.add(j) as f64;
        let m = if v > KLAR { 2 } else { (v > KNAPP) as u8 };
        *marke.add(j) = m;
        knapp |= m == 1;
    }
    if !knapp {
        return;
    }
    let w = b as isize;
    let um = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
    let (mut von, mut bis) = (0usize, 0usize);
    for y in 1..h - 1 {
        for x in 1..b - 1 {
            let j = y * b + x;
            if *marke.add(j) == 1 && um.iter().any(|o| *marke.offset(j as isize + o) == 2) {
                *reihe.add(bis) = j as i32;
                bis += 1;
            }
        }
    }
    for e in 0..bis {
        *marke.add(*reihe.add(e) as usize) = 3;
    }
    let rampe = |v: f64| ((v - KNAPP) / 0.08).clamp(0.0, 1.0);
    let mut e = 1;
    while e < halt && von < bis {
        let a = 0.3 * ((e + 1 - frei) as f64 / (halt - frei) as f64).clamp(0.0, 1.0);
        let ende = bis;
        while von < ende {
            let j = *reihe.add(von) as isize;
            von += 1;
            for o in um {
                let q = j + o;
                if q < 0 || q >= n as isize || *marke.offset(q) != 1 {
                    continue;
                }
                *marke.offset(q) = 3;
                *reihe.add(bis) = q as i32;
                bis += 1;
                gib_ab(f, c, n, l, q as usize, a * rampe(*hier.offset(q) as f64));
            }
        }
        e += 1;
    }
    for j in 0..n {
        if *marke.add(j) == 1 {
            let v = *hier.add(j) as f64;
            gib_ab(f, c, n, l, j, v * rampe(v));
        }
    }
}
/// Was eine Farbe abgibt, bekommen die anderen im Verhältnis ihrer Anteile: So verschiebt sich keine Grenze zwischen ihnen
unsafe fn gib_ab(f: *mut f32, c: usize, n: usize, l: usize, j: usize, a: f64) {
    let hier = f.add(l * n + j);
    let a = a.min(*hier as f64);
    if a <= 0.0 {
        return;
    }
    let andere = || (0..=c).filter(move |q| *q != l).map(move |q| f.add(q * n + j));
    let r: f64 = andere().map(|p| *p as f64).sum();
    if r < 1e-6 {
        return;
    }
    *hier = (*hier as f64 - a) as f32;
    for p in andere() {
        *p += (a * *p as f64 / r) as f32;
    }
}

/// Größter und zweitgrößter Anteil je Zelle: daraus der Wulst am Rand, die Farbe fürs breite Vermengen (klasse, -1: keine) und
/// die Nummer + 1 des Feldes, dem die Zelle so gut wie ganz gehört (rein)
unsafe fn entscheide(f: *const f32, c: usize, n: usize, steil: f32, wulst: *mut f32, rein: *mut i16, klasse: *mut i16) {
    let mut j = 0;
    while j < n {
        let eins = f32x4_splat(-1.0);
        let null = i32x4_splat(0);
        let (mut m, mut e, mut q, mut r) = (eins, eins, null, null);
        for l in 0..c {
            nimm(viere(f.add(l * n), j, n), l, &mut m, &mut e, &mut q, &mut r);
        }
        let farbe = q;
        let p = viere(f.add(c * n), j, n);
        nimm(p, c, &mut m, &mut e, &mut q, &mut r);
        let papier = i32x4_eq(q, i32x4_splat(c as i32));
        let a = f32x4_sub(f32x4_splat(0.5), f32x4_mul(f32x4_sub(p, v128_bitselect(e, m, papier)), f32x4_splat(steil)));
        let a = f32x4_pmin(f32x4_pmax(a, f32x4_splat(0.0)), f32x4_splat(1.0));
        let k = v128_bitselect(farbe, i32x4_splat(-1), f32x4_gt(a, f32x4_splat(0.0)));
        if j + 4 <= n {
            v128_store(wulst.add(j) as *mut v128, a);
            v128_store64_lane::<0>(i16x8_narrow_i32x4(r, r), rein.add(j) as *mut u64);
            v128_store64_lane::<0>(i16x8_narrow_i32x4(k, k), klasse.add(j) as *mut u64);
        } else {
            let (mut x, mut y, mut z) = ([0f32; 4], [0i32; 4], [0i32; 4]);
            v128_store(x.as_mut_ptr() as *mut v128, a);
            v128_store(y.as_mut_ptr() as *mut v128, r);
            v128_store(z.as_mut_ptr() as *mut v128, k);
            for i in 0..n - j {
                *wulst.add(j + i) = x[i];
                *rein.add(j + i) = y[i] as i16;
                *klasse.add(j + i) = z[i] as i16;
            }
        }
        j += 4;
    }
}
#[inline(always)]
fn nimm(v: v128, l: usize, m: &mut v128, e: &mut v128, q: &mut v128, r: &mut v128) {
    let l = l as i32;
    let mehr = f32x4_gt(v, *m);
    *e = v128_bitselect(*m, f32x4_pmax(*e, v), mehr);
    *m = v128_bitselect(v, *m, mehr);
    *q = v128_bitselect(i32x4_splat(l), *q, mehr);
    *r = v128_bitselect(i32x4_splat(l + 1), *r, f32x4_gt(v, f32x4_splat(0.999)));
}
#[inline(always)]
unsafe fn viere(p: *const f32, j: usize, n: usize) -> v128 {
    if j + 4 <= n {
        return v128_load(p.add(j) as *const v128);
    }
    let mut a = [0f32; 4];
    for (i, v) in a.iter_mut().enumerate().take(n - j) {
        *v = *p.add(j + i);
    }
    v128_load(a.as_ptr() as *const v128)
}
