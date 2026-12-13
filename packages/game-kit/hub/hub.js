// The fake hub of the conformance kit: frames one game the way the hub does (Game Contract §5, §6) and records every
// message, so the suite can check them in Node. It does not validate with the contract's schemas: the suite does.
// The suite drives it through `window.fakeHub`.

/** @type {HTMLIFrameElement | undefined} */
let frame;
let config;
let startedAt = 0;
const record = {
  /** Every message from the game's frame: `{ at, origin, data }`, `at` in ms since the frame was added. */
  fromGame: [],
  /** Every message from another source. */
  fromOthers: [],
  /** Every message posted to the game: `{ at, data }`. */
  toGame: [],
  initAt: null,
  readyAt: null,
  /** The data of every `save` answered with `ok: true`, in order. */
  saves: [],
};

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function post(data) {
  record.toGame.push({ at: performance.now() - startedAt, data });
  // The game's origin is opaque, so it cannot be named (§6.2).
  frame.contentWindow.postMessage(data, '*');
}

function onSave(data) {
  if (typeof data.requestId !== 'string' || data.requestId.length < 1 || data.requestId.length > 64) return;
  let size = Number.POSITIVE_INFINITY;
  try {
    size = new TextEncoder().encode(JSON.stringify(data.data)).length;
  } catch {}
  if (data.data === null || data.data === undefined || !Number.isFinite(size)) {
    post({ tohe: true, type: 'saved', requestId: data.requestId, ok: false, error: 'invalid' });
  } else if (size > config.saveBytes) {
    post({ tohe: true, type: 'saved', requestId: data.requestId, ok: false, error: 'too-large' });
  } else {
    record.saves.push(data.data);
    post({ tohe: true, type: 'saved', requestId: data.requestId, ok: true });
  }
}

window.addEventListener('message', (event) => {
  if (!frame || event.source !== frame.contentWindow) {
    record.fromOthers.push({ origin: event.origin, data: event.data });
    return;
  }
  const at = performance.now() - startedAt;
  record.fromGame.push({ at, origin: event.origin, data: event.data });
  const data = event.data;
  if (!isObject(data) || data.tohe !== true) return;
  if (data.type === 'hello') {
    // Only the first valid hello, and only with the manifest's id and version (§5).
    if (record.initAt !== null || data.protocol !== 1 || data.id !== config.id || data.version !== config.version) {
      return;
    }
    record.initAt = at;
    post({
      tohe: true,
      type: 'init',
      protocol: 1,
      seed: config.seed,
      save: config.save,
      locale: config.locale,
      muted: config.muted,
    });
  } else if (data.type === 'ready') {
    if (record.initAt !== null && record.readyAt === null) record.readyAt = at;
  } else if (data.type === 'save') {
    if (record.readyAt !== null) onSave(data);
  }
});

window.fakeHub = {
  /**
   * Frames the game. `config`: `gameUrl` (the entry's URL), `id`, `version`, `saveBytes`, `seed`, `save` (or null),
   * `locale`, `muted`, and `encodeHub` (true: `#hub=` holds the URL-encoded origin; false: the origin as is).
   */
  start(options) {
    if (frame) throw new Error('the fake hub frames one game per page');
    config = options;
    const hub = options.encodeHub ? encodeURIComponent(location.origin) : location.origin;
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.width = '480';
    frame.height = '720';
    frame.src = `${options.gameUrl}#hub=${hub}`;
    startedAt = performance.now();
    document.body.append(frame);
  },
  pause() {
    post({ tohe: true, type: 'pause' });
  },
  resume() {
    post({ tohe: true, type: 'resume' });
  },
  /** Posts any message to the frame, for the probes. */
  post,
  frame: () => frame,
  record: () => record,
};
