const CUSTOMER_TOKEN_KEY = 'mhj_customer_token';
const STAFF_TOKEN_KEY = 'mhj_staff_token';

export function getCustomerToken() {
  return localStorage.getItem(CUSTOMER_TOKEN_KEY) || '';
}

export function setCustomerToken(token) {
  if (token) localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
  else localStorage.removeItem(CUSTOMER_TOKEN_KEY);
}

export function getStaffToken() {
  return localStorage.getItem(STAFF_TOKEN_KEY) || '';
}

export function setStaffToken(token) {
  if (token) localStorage.setItem(STAFF_TOKEN_KEY, token);
  else localStorage.removeItem(STAFF_TOKEN_KEY);
}

async function coreFetch(url, token, options = {}) {
  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (options.rawResponse) {
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const err = new Error(errJson.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = errJson;
      throw err;
    }
    return res;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    err.data = data;
    throw err;
  }
  return data;
}

export function publicFetch(url, options = {}) {
  return coreFetch(url, '', options);
}

export function customerFetch(url, options = {}) {
  return coreFetch(url, getCustomerToken(), options);
}

export function staffFetch(url, options = {}) {
  return coreFetch(url, getStaffToken(), options);
}
