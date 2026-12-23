/** One value in IndexedDB. A write either completes or leaves the old value. */
function request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('cdlhiring-demo', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('data')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('data', mode)
      const result = run(tx.objectStore('data'))
      tx.oncomplete = () => { open.result.close(); resolve(result.result) }
      tx.onabort = () => { open.result.close(); reject(tx.error) }
    }
  })
}
export const loadSnapshot = () => request<unknown>('readonly', (s) => s.get('snapshot'))
export const saveSnapshot = (snapshot: unknown) => request('readwrite', (s) => s.put(snapshot, 'snapshot'))
