import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../api/client.js';

const DEFAULT_SETTINGS = {
  shop_name: "Famous Haryana's Mashhoor Jalebi",
  shop_tagline: 'Crispy Outside, Juicy Inside... A Sweet Delight in Every Bite!',
  shop_address: 'NK Road, Nandyal - 518501, Near Sai Baba Mandir',
  shop_phone: '9215211025, 9215511025',
  shop_gst: '',
  shop_logo: '/images/logo.jpg',
  receipt_footer: 'Thank you for visiting!\nPlease visit again.',
  gst_enabled: 'false',
  gst_rate: '5',
  currency_symbol: '₹',
  timezone: 'Asia/Kolkata',
  printer_mode: 'browser',
  printer_bridge_url: 'http://localhost:9100',
  customer_printer_name: 'Thermal-80mm-Counter',
  kitchen_printer_name: 'Thermal-80mm-Kitchen',
  paper_width: '80mm',
  auto_print_both: 'true',
  default_language: 'en',
};

const SettingsContext = createContext(null);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [storage, setStorage] = useState({ mode: 'local-sqlite', persistent: true });

  const reloadSettings = useCallback(async () => {
    try {
      const data = await apiFetch('/api/settings/public');
      if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
      if (data.storage) setStorage(data.storage);
    } catch {
      // keep defaults if offline
    }
  }, []);

  useEffect(() => {
    reloadSettings();
  }, [reloadSettings]);

  const updateSettings = async (patch) => {
    const data = await apiFetch('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
    return data.settings;
  };

  return (
    <SettingsContext.Provider value={{ settings, storage, reloadSettings, updateSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
