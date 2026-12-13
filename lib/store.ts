/**
 * Reports kept on this device, in IndexedDB. The outbox is not a separate list:
 * a report with no receivedAt has not reached the server yet.
 */
import type { Observation } from "../engine/supply.ts";

const NAME = "lightlog";
const TABLE = "observations";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(TABLE, { keyPath: ["deviceId", "id"] });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (table: IDBObjectStore) => IDBRequest<T> | void) {
  const database = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = database.transaction(TABLE, mode);
      const request = work(transaction.objectStore(TABLE));
      // Wait for the whole transaction: only then is the data really saved.
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const allObservations = async (): Promise<Observation[]> =>
  (await run("readonly", (t) => t.getAll() as IDBRequest<Observation[]>)) ?? [];

export const saveObservations = (observations: Observation[]) =>
  run("readwrite", (t) => {
    for (const o of observations) t.put(o);
  });

export const clearObservations = () => run("readwrite", (t) => void t.clear());
