// The fake hub of the conformance kit: frames one game the way the hub does (Game Contract §5, §6) and records every
// message, so the suite can check them in Node. It does not validate with the contract's schemas: the suite does.
// The suite drives it through `window.fakeHub`.
//
// As the hub does since ADR-0008 and Q-023 (packet K5a, H5 and H19): the frame has
// `sandbox="allow-scripts allow-same-origin"` and the game's own origin; a window message counts only when its source
// is the frame and its origin the game's; `init` goes to the game's origin with a `MessagePort`, and every later
// message, both ways, goes over that port. Window messages from the frame after `init` are recorded and ignored.

/** @type {HTMLIFrameElement | undefined} */
let frame;
let config;
let gameOrigin = '';
let startedAt = 0;
/** @type {MessagePort | undefined} The hub's end of the session's channel, from `init` on. */
let session;
const record = {
  /** Every message from the game: `{ at, origin, via, data }`, `at` in ms since the frame was added. */
  fromGame: [],
  /** Every window message from another source or origin. */
  fromOthers: [],
  /** Every message sent to the game: `{ at, data }`. */
  toGame: [],
  initAt: null,
  readyAt: null,
  /** The answer to each `back`, in order: `{ requestId, stay, after }`, `after` in ms since it was asked. */
  backed: [],
  /** Whether the game sent `leave`. */
  left: false,
  /** The data of every `save` answered with `ok: true`, in order. */
  saves: [],
};

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const now = () => performance.now() - startedAt;

/** Sends a message to the game over the session's port. */
function post(data) {
  if (!session) throw new Error('no session: the game has not been sent init');
  record.toGame.push({ at: now(), data });
  session.postMessage(data);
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

/** A message from the game over the session's port. */
function onSessionMessage(event) {
  record.fromGame.push({ at: now(), origin: event.origin, via: 'port', data: event.data });
  const data = event.data;
  if (!isObject(data) || data.tohe !== true) return;
  if (data.type === 'ready') {
    if (record.readyAt === null) record.readyAt = now();
  } else if (data.type === 'save') {
    if (record.readyAt !== null) onSave(data);
  } else if (data.type === 'backed') {
    const asked = record.toGame.find((sent) => sent.data.type === 'back' && sent.data.requestId === data.requestId);
    if (asked) record.backed.push({ requestId: data.requestId, stay: data.stay, after: now() - asked.at });
  } else if (data.type === 'leave') {
    record.left = true;
  }
}

window.addEventListener('message', (event) => {
  if (!frame || event.source !== frame.contentWindow || event.origin !== gameOrigin) {
    record.fromOthers.push({ origin: event.origin, data: event.data });
    return;
  }
  const at = now();
  record.fromGame.push({ at, origin: event.origin, via: 'window', data: event.data });
  // After init the window is not heard: the session lives on the port.
  if (session) return;
  const data = event.data;
  if (!isObject(data) || data.tohe !== true || data.type !== 'hello') return;
  // Only the first valid hello, and only with the manifest's id and version (§5).
  if (data.protocol !== 1 || data.id !== config.id || data.version !== config.version) return;
  const channel = new MessageChannel();
  session = channel.port1;
  session.onmessage = onSessionMessage;
  record.initAt = at;
  const init = {
    tohe: true,
    type: 'init',
    protocol: 1,
    seed: config.seed,
    save: config.save,
    locale: config.locale,
    muted: config.muted,
    // A hub before ADR-0013 sends no theme: `theme: null` in the config leaves it out.
    ...(config.theme === null ? {} : { theme: config.theme }),
    // Only to a game with `screen: "whole"`, and not from a hub before ADR-0018: `insets: null` leaves them out.
    ...(config.insets === null ? {} : { insets: config.insets }),
  };
  record.toGame.push({ at, data: init });
  frame.contentWindow.postMessage(init, gameOrigin, [channel.port2]);
});

window.fakeHub = {
  /**
   * Frames the game. `config`: `gameUrl` (the entry's URL, on the game's own origin), `id`, `version`, `saveBytes`,
   * `seed`, `save` (or null), `locale`, `muted`, `theme` (`light`, `dark`, or null for none),
   * `insets` (or null for none), and `encodeHub` (true: `#hub=` holds the URL-encoded origin; false: the origin as is).
   */
  start(options) {
    if (frame) throw new Error('the fake hub frames one game per page');
    config = options;
    gameOrigin = new URL(options.gameUrl).origin;
    const hub = options.encodeHub ? encodeURIComponent(location.origin) : location.origin;
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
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
  /** Sends `settings` (ADR-0013). */
  settings(theme, muted) {
    post({ tohe: true, type: 'settings', theme, muted });
  },
  /** Asks the game about a "back" (ADR-0018). */
  back(requestId) {
    post({ tohe: true, type: 'back', requestId });
  },
  /** Sends any message to the game over the session's port. */
  post,
  frame: () => frame,
  record: () => record,
};
