import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io as createSocket } from 'socket.io-client';
import { getCustomerToken, getStaffToken, staffFetch } from '../api/client.js';
import {
  listOfflineOrders,
  markOfflineOrderConflict,
  removeOfflineOrder,
} from './idb.js';

const SyncContext = createContext(null);

export function SyncProvider({ staff, customer, children }) {
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  // ONLINE | OFFLINE | SYNCING | SYNC COMPLETED
  const [syncState, setSyncState] = useState(() =>
    typeof navigator !== 'undefined' && navigator.onLine ? 'ONLINE' : 'OFFLINE'
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [socket, setSocket] = useState(null);
  const syncingRef = useRef(false);

  const refreshPendingCount = useCallback(async () => {
    const queued = await listOfflineOrders();
    setPendingCount(queued.length);
    return queued;
  }, []);

  const syncPendingOrders = useCallback(async () => {
    if (syncingRef.current) return;
    if (!staff || staff.must_change_password) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOnline(false);
      setSyncState('OFFLINE');
      return;
    }

    const queued = await listOfflineOrders();
    setPendingCount(queued.length);
    const pendingToUpload = queued.filter((q) => q.sync_status !== 'conflict');
    if (pendingToUpload.length === 0) {
      setSyncState('ONLINE');
      return;
    }

    syncingRef.current = true;
    setSyncState('SYNCING');
    try {
      const res = await staffFetch('/api/staff/orders/sync', {
        method: 'POST',
        body: JSON.stringify({ orders: pendingToUpload }),
      });
      for (const item of res.results || []) {
        if (item.status === 'synced' || item.status === 'duplicate_skipped') {
          await removeOfflineOrder(item.client_request_id);
        } else if (item.status === 'conflict') {
          await markOfflineOrderConflict(item.client_request_id, item.error || 'Sync conflict');
        }
      }
      const remaining = await refreshPendingCount();
      setLastSyncedAt(new Date().toISOString());
      setSyncState(remaining.length === 0 ? 'SYNC COMPLETED' : 'ONLINE');
      setTimeout(() => {
        setSyncState((curr) => (curr === 'SYNC COMPLETED' ? 'ONLINE' : curr));
      }, 4000);
    } catch {
      // Network might still be flaky
      const reachable = await fetch('/api/health')
        .then((r) => r.ok)
        .catch(() => false);
      setOnline(reachable);
      setSyncState(reachable ? 'ONLINE' : 'OFFLINE');
    } finally {
      syncingRef.current = false;
    }
  }, [refreshPendingCount, staff]);

  // Network listeners + health check heartbeat
  useEffect(() => {
    refreshPendingCount();

    const checkConnection = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setOnline(false);
        setSyncState('OFFLINE');
        return;
      }
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok) {
          setOnline(true);
          await syncPendingOrders();
        } else {
          setOnline(false);
          setSyncState('OFFLINE');
        }
      } catch {
        setOnline(false);
        setSyncState('OFFLINE');
      }
    };

    const onOnline = () => {
      setOnline(true);
      checkConnection();
    };
    const onOffline = () => {
      setOnline(false);
      setSyncState('OFFLINE');
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const interval = setInterval(checkConnection, 15000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      clearInterval(interval);
    };
  }, [refreshPendingCount, syncPendingOrders]);

  // Trigger sync as soon as staff logs in
  useEffect(() => {
    if (staff && !staff.must_change_password && online) {
      syncPendingOrders();
    }
  }, [staff, online, syncPendingOrders]);

  // Optional Socket.IO connection (works seamlessly on Node/Render/VPS; falls back cleanly on serverless)
  useEffect(() => {
    if (!online) return;
    const token = staff ? getStaffToken() : customer ? getCustomerToken() : '';
    const s = createSocket({
      path: '/socket.io',
      auth: token ? { token } : {},
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 3,
    });
    setSocket(s);
    return () => {
      s.disconnect();
      setSocket(null);
    };
  }, [online, staff, customer]);

  return (
    <SyncContext.Provider
      value={{
        online,
        syncState,
        pendingCount,
        lastSyncedAt,
        socket,
        syncPendingOrders,
        refreshPendingCount,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync must be used within SyncProvider');
  return ctx;
}
