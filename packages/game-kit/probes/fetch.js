// Fetches a file of the game's own folder under the production CSP, `connect-src 'self'` (Game Contract §6.3).
fetch('./data.json')
  .then(async (response) => ({ status: response.status, body: await response.json() }))
  .catch((error) => ({ error: error?.name ?? String(error) }))
  .then((result) => parent.postMessage({ probe: 'fetch', result }, '*'));
