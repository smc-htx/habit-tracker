// Saves everything in this browser with IndexedDB. Nothing is sent anywhere.
//
// Ratings are never stored. They are worked out from entries, goals and cutoffs.
//   entries  sleep, taps, exercise, reading, prayer, weight and "None today" records, each with a day
//   books    titles, current or finished
//   goals    what is measured, daily or weekly, and which direction is better
//   cutoffs  one record per goal version: goal, start date, Great, Good
//   meta     small settings, such as the last Zyn strength

export const STORES = ['entries', 'books', 'goals', 'cutoffs', 'meta'];
const VERSION = 1;

const done = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export async function openStore(name = 'habit-tracker') {
  const request = indexedDB.open(name, VERSION);
  request.onupgradeneeded = () => {
    for (const store of STORES) {
      if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store, { keyPath: 'id' });
    }
  };
  const db = await done(request);
  db.onversionchange = () => db.close();

  return {
    async load() {
      const tx = db.transaction(STORES);
      const lists = await Promise.all(STORES.map((s) => done(tx.objectStore(s).getAll())));
      return Object.fromEntries(STORES.map((s, i) => [s, new Map(lists[i].map((r) => [r.id, r]))]));
    },
    /** All of a change is saved, or none of it. */
    save(edits) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction([...new Set(edits.map((e) => e.store))], 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = tx.onerror = () => reject(tx.error);
        for (const { store, id, after } of edits) {
          if (after) tx.objectStore(store).put(after);
          else tx.objectStore(store).delete(id);
        }
      });
    },
  };
}
