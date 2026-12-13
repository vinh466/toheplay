// Reports the fragment as the browser gives it to the game.
parent.postMessage({ probe: 'hash', hash: location.hash }, '*');
