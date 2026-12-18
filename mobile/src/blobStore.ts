/**
 * Small IndexedDB blob store for uploaded GLB files and exported renders.
 * Metadata stays in localStorage; potentially large binaries stay out of it.
 * The in-memory fallback keeps the app usable in privacy modes where IndexedDB
 * is unavailable, while normal Android WebView builds use durable IndexedDB.
 */

const DB_NAME = "ufuq-android";
const DB_VERSION = 1;
const STORE_NAME = "blobs";
const memoryBlobs = new Map<string, Blob>();
let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is unavailable"));
  }
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Cannot open IndexedDB"));
      request.onblocked = () => reject(new Error("IndexedDB is blocked"));
    });
  }
  return databasePromise;
}

async function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = operation(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
    transaction.onabort = () => reject(new Error("IndexedDB transaction aborted"));
  });
}

export async function putBlob(key: string, blob: Blob): Promise<void> {
  memoryBlobs.set(key, blob);
  try {
    await withStore("readwrite", (store) => store.put(blob, key));
  } catch {
    // The memory copy still supports this session. Metadata remains useful even
    // when a browser disables persistent storage.
  }
}

export async function getBlob(key: string): Promise<Blob | null> {
  const memory = memoryBlobs.get(key);
  if (memory) return memory;
  try {
    const blob = await withStore<Blob | undefined>("readonly", (store) =>
      store.get(key)
    );
    if (blob) {
      memoryBlobs.set(key, blob);
      return blob;
    }
  } catch {
    // Fall through to the same not-found result as a missing object.
  }
  return null;
}

export async function deleteBlob(key: string): Promise<void> {
  memoryBlobs.delete(key);
  try {
    await withStore("readwrite", (store) => store.delete(key));
  } catch {
    // Best-effort cleanup; the in-memory object is already removed.
  }
}
