// The fixture games of the E2E suite (packet K5a, H16): protocol 1 by hand, over the port of Q-023, so a fixture can
// misbehave on purpose. The mode comes from <meta name="fixture">. The harness copies this file into each fixture's
// folder. State for the tests: `window.fixture`.
//   saver          saves on demand: `fixture.save(data)` resolves with the hub's `saved`;
//   quiet          holds the whole screen and does not answer "back" until `fixture.answer(stay)`; `fixture.leave()`
//                  leaves;
//   navigate       saves once after ready, then navigates its own frame to second.html;
//   second         the document a navigation lands on: says hello and saves on the window;
//   wrong-version  says hello with a version the manifest does not have;
//   forge          not a game: posts to its parent, from another origin, a hello naming the game and version of its
//                  query (`?id=…&version=…`) and a save.
const mode = document.querySelector('meta[name="fixture"]')?.getAttribute('content');
const hub = new URLSearchParams(location.hash.slice(1)).get('hub') ?? '*';
const state = { mode, inits: [], received: [], saved: [] };
window.fixture = state;

const manifest = await (await fetch('./game.json')).json();
const version = mode === 'wrong-version' ? '9.9.9' : manifest.version;
const hello = { tohe: true, type: 'hello', protocol: 1, id: manifest.id, version };

if (mode === 'forge') {
  const query = new URLSearchParams(location.search);
  const forged = { tohe: true, type: 'hello', protocol: 1, id: query.get('id'), version: query.get('version') };
  parent.postMessage(forged, '*');
  parent.postMessage({ tohe: true, type: 'save', requestId: 'forged', data: { taps: 999 } }, '*');
} else {
  let port;
  let lastRequest = 0;
  const pending = new Map();
  state.save = (data) =>
    new Promise((resolve) => {
      lastRequest += 1;
      const requestId = String(lastRequest);
      pending.set(requestId, resolve);
      port.postMessage({ tohe: true, type: 'save', requestId, data });
    });
  let asked;
  state.answer = (stay) => port.postMessage({ tohe: true, type: 'backed', requestId: asked, stay });
  state.leave = () => port.postMessage({ tohe: true, type: 'leave' });
  const retry = setInterval(() => parent.postMessage(hello, hub), 250);
  parent.postMessage(hello, hub);
  if (mode === 'second') {
    parent.postMessage({ tohe: true, type: 'save', requestId: 'second', data: { step: 2 } }, hub);
  }
  addEventListener('message', (event) => {
    if (event.source !== parent) return;
    state.received.push({ via: 'window', type: event.data?.type });
    if (event.data?.type !== 'init' || port || event.ports.length !== 1) return;
    clearInterval(retry);
    state.inits.push(event.data);
    [port] = event.ports;
    port.onmessage = (message) => {
      state.received.push({ via: 'port', type: message.data?.type });
      if (message.data?.type === 'back') asked = message.data.requestId;
      if (message.data?.type !== 'saved') return;
      state.saved.push(message.data);
      pending.get(message.data.requestId)?.(message.data);
      pending.delete(message.data.requestId);
    };
    port.postMessage({ tohe: true, type: 'ready' });
    if (mode === 'navigate') {
      state.save({ step: 1 }).then(() => {
        location.href = `./second.html${location.hash}`;
      });
    }
  });
}
