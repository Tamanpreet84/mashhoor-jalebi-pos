const DB_NAME = 'mashhoor_jalebi_pos_idb';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB unavailable'));
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('offline_orders')) {
        db.createObjectStore('offline_orders', { keyPath: 'client_request_id' });
      }
      if (!db.objectStoreNames.contains('orders_cache')) {
        db.createObjectStore('orders_cache', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readonly');
      const req = tx.objectStore('kv').get(key);
      req.onsuccess = () => resolve(req.result?.value ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function idbSet(key, value) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ key, value, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  }
}

export async function getNextOfflineRefs() {
  const prev = Number((await idbGet('offline_seq')) || 0);
  const next = prev + 1;
  await idbSet('offline_seq', next);
  const pad = String(next).padStart(4, '0');
  return {
    orderNumber: `OFF-ORD-${pad}`,
    billNumber: `OFF-BILL-${pad}`,
    offlineRef: `OFF-${pad}`,
  };
}

export async function enqueueOfflineOrder(orderPayload) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('offline_orders', 'readwrite');
    tx.objectStore('offline_orders').put({
      ...orderPayload,
      sync_status: 'pending',
      enqueued_at: new Date().toISOString(),
    });
    tx.oncomplete = () => resolve(orderPayload);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineOrders() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('offline_orders', 'readonly');
      const req = tx.objectStore('offline_orders').getAll();
      req.onsuccess = () => {
        const rows = req.result || [];
        rows.sort((a, b) => String(b.created_at_override || '').localeCompare(String(a.created_at_override || '')));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeOfflineOrder(clientRequestId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('offline_orders', 'readwrite');
    tx.objectStore('offline_orders').delete(clientRequestId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function markOfflineOrderConflict(clientRequestId, error) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('offline_orders', 'readwrite');
    const store = tx.objectStore('offline_orders');
    const getReq = store.get(clientRequestId);
    getReq.onsuccess = () => {
      const existing = getReq.result;
      if (existing) {
        store.put({ ...existing, sync_status: 'conflict', sync_error: error });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function cacheSyncedOrders(orders) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('orders_cache', 'readwrite');
      const store = tx.objectStore('orders_cache');
      for (const o of (orders || []).slice(0, 100)) {
        store.put(o);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function listCachedOrders() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('orders_cache', 'readonly');
      const req = tx.objectStore('orders_cache').getAll();
      req.onsuccess = () => {
        const rows = req.result || [];
        rows.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}
