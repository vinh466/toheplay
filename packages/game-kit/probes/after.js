// The document the frame navigated to: records every message it receives and reports them when asked.
const received = [];
addEventListener('message', (event) => {
  received.push({ data: event.data, ports: event.ports.length });
  if (event.source === parent && event.data?.probe === 'report') {
    parent.postMessage({ probe: 'after-report', received }, '*');
  }
});
parent.postMessage({ probe: 'loaded', page: 'after' }, '*');
