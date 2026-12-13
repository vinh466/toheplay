// A classic script, fetched without CORS: reports whether the module script ran. Module scripts are deferred, so by
// the load event they have run or failed.
addEventListener('load', () => {
  parent.postMessage({ probe: 'cors', moduleRan: globalThis.probeModuleRan === true }, '*');
});
