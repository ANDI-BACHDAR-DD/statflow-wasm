/**
 * A copy of each opened file, in this browser's own storage (IndexedDB). It lets a workspace open again without asking for
 * the file. It never leaves the device, and signing out removes it.
 */
export type StoredFile = { name: string; blob: Blob; sheet?: string };

const [DATABASE, STORE] = ["statflow", "files"];

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB is not available"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error("The browser refused to store the file"));
    });
  } finally {
    db.close();
  }
}

/** False when the browser has no room or no storage, as in some private windows. The workspace then asks for the file again. */
export const storeFile = (workspace: string, file: StoredFile): Promise<boolean> => withStore("readwrite", (s) => s.put(file, workspace)).then(() => true, () => false);
export const storedFile = (workspace: string): Promise<StoredFile | undefined> => withStore<StoredFile | undefined>("readonly", (s) => s.get(workspace) as IDBRequest<StoredFile | undefined>).catch(() => undefined);
export const forgetFile = (workspace: string): Promise<void> => withStore("readwrite", (s) => s.delete(workspace)).catch(() => undefined);
export const forgetAllFiles = (): Promise<void> => withStore("readwrite", (s) => s.clear()).then(() => undefined, () => undefined);
