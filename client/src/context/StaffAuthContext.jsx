import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getStaffToken, setStaffToken, staffFetch } from '../api/client.js';

const StaffAuthContext = createContext(null);

export function StaffAuthProvider({ children }) {
  const [staff, setStaff] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshStaff = useCallback(async () => {
    const token = getStaffToken();
    if (!token) {
      setStaff(null);
      setLoading(false);
      return;
    }
    try {
      const res = await staffFetch('/api/staff/auth/me');
      setStaff(res.staff);
    } catch (err) {
      // Keep offline cached session only if network failed (not 401/403)
      if (err.status === 401 || err.status === 403) {
        setStaffToken('');
        setStaff(null);
      } else {
        const cached = localStorage.getItem('mhj_staff_cached_profile');
        if (cached) {
          try {
            setStaff(JSON.parse(cached));
          } catch {
            setStaff(null);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStaff();
  }, [refreshStaff]);

  const loginStaff = async (username, password) => {
    const res = await staffFetch('/api/staff/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (res.token) setStaffToken(res.token);
    if (res.staff) {
      localStorage.setItem('mhj_staff_cached_profile', JSON.stringify(res.staff));
      setStaff(res.staff);
    }
    return res.staff;
  };

  const changeInitialPassword = async (current_password, new_password, confirm_password) => {
    const res = await staffFetch('/api/staff/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password, confirm_password }),
    });
    if (res.token) setStaffToken(res.token);
    if (res.staff) {
      localStorage.setItem('mhj_staff_cached_profile', JSON.stringify(res.staff));
      setStaff(res.staff);
    }
    return res.staff;
  };

  const logoutStaff = async () => {
    try {
      await staffFetch('/api/staff/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStaffToken('');
    localStorage.removeItem('mhj_staff_cached_profile');
    setStaff(null);
  };

  return (
    <StaffAuthContext.Provider
      value={{
        staff,
        loading,
        loginStaff,
        changeInitialPassword,
        logoutStaff,
        refreshStaff,
      }}
    >
      {children}
    </StaffAuthContext.Provider>
  );
}

export function useStaffAuth() {
  const ctx = useContext(StaffAuthContext);
  if (!ctx) throw new Error('useStaffAuth must be used within StaffAuthProvider');
  return ctx;
}
