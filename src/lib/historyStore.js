const DB_NAME = 'bananice-history'
const STORE = 'scans'

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function runTransaction(mode, work) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const request = work(tx.objectStore(STORE))
        let result
        if (request) {
          request.onsuccess = () => {
            result = request.result
          }
          request.onerror = () => reject(request.error)
        }
        tx.oncomplete = () => {
          db.close()
          resolve(result)
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }),
  )
}

export async function listScans() {
  const scans = (await runTransaction('readonly', (store) => store.getAll())) || []
  return scans.sort((a, b) => b.timestamp - a.timestamp)
}

export function saveScan(scan) {
  return runTransaction('readwrite', (store) => store.put(scan))
}

export function clearScans() {
  return runTransaction('readwrite', (store) => store.clear())
}
