import { trace } from './trace.js';
onmessage = (e) => {
  try { postMessage({ done: trace(e.data.img, e.data.opt, (p) => postMessage({ progress: p })) }); }
  catch (err) { postMessage({ error: String(err?.message || err) }); }
};
