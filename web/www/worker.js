// The game runs here: it keeps its own loop like the DOS original and
// blocks this worker (Atomics.wait) while it waits. Picture, keyboard,
// gamepads and sound go through SharedArrayBuffers shared with the page
// (see src/engine/sys_web.rs). Before that the page's episode menu asks
// for the title screens ("title": 320x200 RGBA from the data files).
import init, { layout, start, title_image } from './pkg/keen_web.js';

await init();
postMessage({ type: 'ready', layout: layout() });

onmessage = (e) => {
  const m = e.data;
  if (m.type === 'title') {
    try {
      const rgba = title_image(m.files);
      postMessage({ type: 'title', id: m.id, rgba }, [rgba.buffer]);
    } catch (err) {
      postMessage({ type: 'title', id: m.id, error: String(err) });
    }
    return;
  }
  if (m.type !== 'start') return;
  try {
    start(m.ctrl, m.frame, m.audio, m.files, m.args, (kind, path, data) => {
      if (kind === 'write') postMessage({ type: kind, path, data }, [data.buffer]);
      else postMessage({ type: kind, path });
    });
  } catch (err) {
    postMessage({ type: 'error', path: String(err) });
  }
};
