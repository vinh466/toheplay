// Runs in the page of a person on the dev form (packet dev-form, V5): it asks what stands now, loads again when a build
// is new, and shows an error over the page, which lets touches through. An agent's page is left alone: it would load
// under the agent's hands.
if (!navigator.webdriver) {
  const EVERY_MS = 300;
  /** The builds this page was made of. The hub's is known from the start, a game's once it is asked for. */
  const seen = new Map([['hub', document.currentScript.dataset.build]]);

  const show = (error) => {
    let box = document.getElementById('dev-error');
    if (!error) return box?.remove();
    if (!box) {
      box = Object.assign(document.createElement('pre'), { id: 'dev-error' });
      box.style.cssText =
        'position:fixed;inset:auto 8px 8px;max-height:45%;overflow:hidden;margin:0;padding:12px;z-index:99;' +
        'background:#450a0aee;color:#fff;border-radius:12px;font:12px/1.5 monospace;white-space:pre-wrap;' +
        'pointer-events:none';
      document.body.append(box);
    }
    box.textContent = error;
  };

  const look = async () => {
    if (document.hidden) return;
    // The form may be starting again: then the next look finds it.
    const answer = await fetch(`/__dev/state?at=${encodeURIComponent(location.pathname)}`).catch(() => undefined);
    if (!answer?.ok) return;
    const parts = await answer.json();
    if (parts.some(({ id, build }) => seen.has(id) && seen.get(id) !== build)) return location.reload();
    for (const { id, build } of parts) seen.set(id, build);
    show(
      parts
        .filter(({ error }) => error)
        .map(({ id, error }) => `${id}: ${error}`)
        .join('\n\n'),
    );
  };
  const again = () => look().finally(() => setTimeout(again, EVERY_MS));
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', again);
  else again();
}
