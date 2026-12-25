//! Rechenkern von Krakelo für WebAssembly mit SIMD (128 Bit), ohne Abhängigkeiten.
//! Dieselben Verfahren stehen in js/acryl.js, js/spur.js, js/rund.js, js/nass.js und js/trace.js in JavaScript und dienen dort
//! als Ersatz, wenn ein Browser kein SIMD kennt. Speicher vergibt js/kern.js: Es legt Ein- und Ausgaben hintereinander ab
//! __heap_base ab und ruft dann eine Funktion auf. Zwischen zwei Aufrufen bleibt nichts liegen.
#![no_std]
#![allow(clippy::missing_safety_doc, clippy::too_many_arguments)]

mod acryl;
mod bild;
mod glocke;
mod mathe;
mod nass;
mod runde;

#[panic_handler]
fn panik(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}
