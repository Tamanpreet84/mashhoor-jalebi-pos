import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { customerFetch, getCustomerToken, setCustomerToken } from '../api/client.js';

const CustomerAuthContext = createContext(null);

export function CustomerAuthProvider({ children }) {
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshCustomer = useCallback(async () => {
    const token = getCustomerToken();
    if (!token) {
      setCustomer(null);
      setLoading(false);
      return;
    }
    try {
      const res = await customerFetch('/api/customer/auth/me');
      setCustomer(res.customer);
    } catch {
      setCustomerToken('');
      setCustomer(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCustomer();
  }, [refreshCustomer]);

  const loginCustomer = async (mobile, password) => {
    const res = await customerFetch('/api/customer/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile, password }),
    });
    if (res.token) setCustomerToken(res.token);
    setCustomer(res.customer);
    return res.customer;
  };

  const registerCustomer = async (payload) => {
    return customerFetch('/api/customer/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  };

  const verifyOtp = async (mobile, otp, purpose = 'register') => {
    const res = await customerFetch('/api/customer/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ mobile, otp, purpose }),
    });
    if (purpose === 'register' && res.token) {
      setCustomerToken(res.token);
      setCustomer(res.customer);
    }
    return res;
  };

  const logoutCustomer = async () => {
    try {
      await customerFetch('/api/customer/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setCustomerToken('');
    setCustomer(null);
  };

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        loading,
        loginCustomer,
        registerCustomer,
        verifyOtp,
        logoutCustomer,
        refreshCustomer,
        setCustomer,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) throw new Error('useCustomerAuth must be used within CustomerAuthProvider');
  return ctx;
}
