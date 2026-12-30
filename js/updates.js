// Offline use and updates. The service worker (sw.js) keeps a full copy of the app on the phone.
const $ = (id) => document.getElementById(id);

export async function startUpdates({ settle }) {
  if (!('serviceWorker' in navigator)) { $('offline').textContent = 'This browser cannot keep the app for offline use.'; return; }
  const workers = navigator.serviceWorker;
  let asked = false;
  const ready = () => { $('offline').textContent = 'The app is saved on this device and works offline.'; };
  workers.ready.then(ready);
  workers.addEventListener('controllerchange', () => { if (asked) location.reload(); });

  let found;
  try { found = await workers.register('sw.js', { updateViaCache: 'none' }); }
  catch (error) { console.error(error); $('offline').textContent = 'The app is not saved for offline use yet. Open it again with an internet connection.'; return; }

  const offer = () => { $('update-bar').hidden = !(found.waiting && workers.controller); };
  const follow = (worker) => worker?.addEventListener('statechange', offer);
  offer();
  follow(found.installing);
  found.addEventListener('updatefound', () => follow(found.installing));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) found.update().catch(() => {}); });

  $('update').addEventListener('click', async () => {
    await settle(); // save anything still being typed
    asked = true;
    if (found.waiting) found.waiting.postMessage('update');
    else location.reload();
  });
}
