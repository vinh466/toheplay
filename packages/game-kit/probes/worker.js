// Starts a classic worker from the game's own folder under the production CSP, `worker-src 'self' blob:` (Game
// Contract §11), and reports what it says or why it failed.
const report = (result) => parent.postMessage({ probe: 'worker', result }, '*');
try {
  const worker = new Worker('./worker-script.js');
  worker.onmessage = (event) => report({ ran: event.data });
  worker.onerror = (event) => report({ error: event.message || 'error event' });
} catch (error) {
  report({ threw: error?.name ?? String(error) });
}
