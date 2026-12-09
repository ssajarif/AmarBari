// Shared in-memory IndexedDB & localStorage shims for Bun test suites.
// Using a single shared module avoids overwriting globalThis.indexedDB after
// src/db/indexedDb.ts caches its module-level `dbPromise`.

export const rawTables = new Map<string, Map<string, unknown>>();
export const localStore = new Map<string, string>();

let installed = false;
let injectedTxFailure:
  | null
  | ((storeName: string, op: 'put' | 'delete' | 'clear') => Error | null) =
  null;

export function setInjectedTxFailure(
  fn:
    | null
    | ((storeName: string, op: 'put' | 'delete' | 'clear') => Error | null)
): void {
  injectedTxFailure = fn;
}

export function ensureBrowserStorageShims(): void {
  if (installed) return;
  installed = true;

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => localStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        localStore.set(k, String(v));
      },
      removeItem: (k: string) => {
        localStore.delete(k);
      },
      clear: () => localStore.clear(),
    },
  });

  const makeRequest = <T>(executor: () => T) => {
    const req: {
      result?: T;
      error?: Error;
      onsuccess: null | (() => void);
      onerror: null | (() => void);
    } = {
      onsuccess: null,
      onerror: null,
    };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.();
      } catch (err) {
        req.error = err instanceof Error ? err : new Error(String(err));
        req.onerror?.();
      }
    });
    return req;
  };

  const dbApi = {
    close: () => {},
    objectStoreNames: {
      contains: (name: string) => rawTables.has(name),
    },
    createObjectStore: (name: string) => {
      if (!rawTables.has(name)) {
        rawTables.set(name, new Map());
      }
    },
    transaction: (storeNames: string | string[]) => {
      const names = Array.isArray(storeNames) ? storeNames : [storeNames];
      const snapshots = new Map<string, Map<string, unknown>>();
      for (const n of names) {
        if (!rawTables.has(n)) {
          rawTables.set(n, new Map());
        }
        snapshots.set(n, structuredClone(rawTables.get(n)!));
      }

      let finished = false;
      let pendingAbort = false;
      const rollback = () => {
        for (const [n, snap] of snapshots.entries()) {
          rawTables.set(n, snap);
        }
      };
      const failTx = (err: Error, isAbort = false) => {
        if (finished) return;
        finished = true;
        pendingAbort = true;
        tx.error = err;
        rollback();
        if (isAbort) {
          tx.onabort?.();
        } else {
          tx.onerror?.();
        }
      };

      const tx = {
        error: null as Error | null,
        oncomplete: null as null | (() => void),
        onerror: null as null | (() => void),
        onabort: null as null | (() => void),
        abort: () => failTx(new Error('Transaction aborted'), true),
        objectStore: (name: string) => {
          if (!names.includes(name)) {
            throw new Error(`Store ${name} not part of transaction`);
          }
          if (!rawTables.has(name)) {
            rawTables.set(name, new Map());
          }
          const table = rawTables.get(name)!;
          return {
            getAll: () => makeRequest(() => Array.from(table.values())),
            count: () => makeRequest(() => table.size),
            put: (value: { id: string }) => {
              const err = injectedTxFailure?.(name, 'put');
              if (err) {
                pendingAbort = true;
                queueMicrotask(() => failTx(err));
                return;
              }
              if (!finished && !pendingAbort) {
                table.set(value.id, structuredClone(value));
              }
            },
            delete: (id: string) => {
              const err = injectedTxFailure?.(name, 'delete');
              if (err) {
                pendingAbort = true;
                queueMicrotask(() => failTx(err));
                return;
              }
              if (!finished && !pendingAbort) {
                table.delete(id);
              }
            },
            clear: () => {
              const err = injectedTxFailure?.(name, 'clear');
              if (err) {
                pendingAbort = true;
                queueMicrotask(() => failTx(err));
                return;
              }
              if (!finished && !pendingAbort) {
                table.clear();
              }
            },
          };
        },
      };
      queueMicrotask(() => {
        if (!finished && !pendingAbort) {
          finished = true;
          tx.oncomplete?.();
        }
      });
      return tx;
    },
  };

  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: {
      open: () => {
        const req = {
          result: dbApi,
          error: null as Error | null,
          onupgradeneeded: null as null | (() => void),
          onsuccess: null as null | (() => void),
          onerror: null as null | (() => void),
        };
        queueMicrotask(() => {
          req.onupgradeneeded?.();
          req.onsuccess?.();
        });
        return req;
      },
      deleteDatabase: () => makeRequest(() => undefined),
    },
  });
}

export function resetBrowserStorageShims(): void {
  injectedTxFailure = null;
  localStore.clear();
  for (const table of rawTables.values()) {
    table.clear();
  }
}
