import { trace } from './trace.js';
import { bereit } from './kern.js';
onmessage = async (e) => {
  await bereit;
  try { postMessage({ done: trace(e.data.img, e.data.opt, (p) => postMessage({ progress: p })) }); }
  catch (err) { postMessage({ error: String(err?.message || err) }); }
};
