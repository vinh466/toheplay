// Tries to read the hub's document, location and storage from the game's own origin (Game Contract §6.1). Each read
// is reported as its value or the name of what it threw.
const attempt = (read) => {
  try {
    return { value: String(read()) };
  } catch (error) {
    return { threw: error?.name ?? String(error) };
  }
};
parent.postMessage(
  {
    probe: 'parent',
    location: attempt(() => parent.location.href),
    document: attempt(() => parent.document.title),
    storage: attempt(() => parent.localStorage.length),
  },
  '*',
);
