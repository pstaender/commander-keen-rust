# Browser build (WebAssembly) – developer notes

User docs (building, page, options): `README.md` in this folder.

- Crate `keen-web` (cdylib, empty except on wasm32). `build.sh` runs
  `wasm-pack build --target web`, output in `dist/` (static site);
  `build.sh [--data DIR]... | --no-data` copies data (default: ../KEEN4,
  ../KEEN5, ../KEEN6, any case, those that exist) to `dist/data/k<ep>/`,
  `files.json` lists them per episode, plus `title.png` (title screen,
  extracted with the native `keen4 --dump-title`, `dump::title_rgba`). Needs wasm-pack
  and the wasm32-unknown-unknown target. `serve.mjs` (Node.js/Bun) serves
  it with the COOP/COEP headers; without them `www/coi-sw.js` (service
  worker) adds them.
- The page starts with an episode menu (title screens: the served
  `title.png`, else rendered by the worker, `title_image` in `src/lib.rs`,
  e.g. for files added in the page; a click starts the episode). Quitting
  reloads the page with `?ep=<episode>` (fresh worker and buffers) after
  the pending IndexedDB writes.
- The game runs in a web worker (`www/worker.js`) and blocks there;
  `src/engine/sys_web.rs` (repo root) replaces `sys.rs` on wasm32 (same
  API) and shares SharedArrayBuffers with the page (`www/main.js`): key
  events (scan codes from `input::KEY_CODES`), gamepad states (Gamepad
  API: standard mapping = `PadInput::Button` codes, else raw buttons /
  axes / hat), the frame (RGBA) and a sample ring for the AudioWorklet
  (`www/audio.js`). Buffer layout constants come from `layout()`.
- winit, softbuffer, gilrs and rodio are native-only (sound.rs has a small
  stand-in for rodio on wasm: no sinks, so no audio packs / MIDI).
  Gamepad actions are applied by `Input::apply_pad` on both platforms.
- Game code must use `src/vfs.rs` (in memory in the browser, filled by the
  page, changes reported through a hook) instead of `std::fs`, and
  `vfs::now_since_epoch` / `Sys::sleep_ms` (SystemTime and
  `thread::sleep` panic on wasm).
- Test in Chrome headless over the DevTools protocol (fake gamepads by
  replacing `navigator.getGamepads`).
