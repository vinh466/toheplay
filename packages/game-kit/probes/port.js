// The first document: takes the port the hub transfers, says hello on it and, once the hub acknowledges, navigates
// its own frame to after.html (Game Contract §6.1; Q-023 option 1).
addEventListener('message', (event) => {
  if (event.source !== parent || event.data?.probe !== 'port' || event.ports.length !== 1) return;
  const [port] = event.ports;
  port.onmessage = (message) => {
    if (message.data === 'ack') location.href = './after.html';
  };
  port.postMessage({ from: 'first' });
});
parent.postMessage({ probe: 'loaded', page: 'first' }, '*');
