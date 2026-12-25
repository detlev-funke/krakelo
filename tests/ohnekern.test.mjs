// Dieselben Tests für Acryl und nasse Farbe noch einmal ohne Rechenkern: So rechnen Browser, die kein WebAssembly SIMD kennen.
import { bereit, ohneKern } from '../js/kern.js';
await bereit; ohneKern(true); await import('./acryl.test.mjs'); await import('./nass.test.mjs');
