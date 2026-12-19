import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { publicFetch, staffFetch } from '../api/client.js';
import { idbGet, idbSet } from '../offline/idb.js';

const DEFAULT_SETTINGS = {
  shop_name: "Famous Haryana's Mashhoor Jalebi",
  shop_tagline: 'Crispy Outside, Juicy Inside... A Sweet Delight in Every Bite!',
  shop_address: 'NK Road, Nandyal - 518501, Near Sai Baba Mandir',
  shop_phone: '+91 9215211025, +91 9215511025',
  owner_whatsapp: '+919215211025',
  shop_gst: '',
  shop_logo: '/images/logo.jpg',
  receipt_footer: 'Thank you for visiting!\nPlease visit again.',
  gst_enabled: 'false',
  gst_rate: '5',
  currency_symbol: '₹',
  timezone: 'Asia/Kolkata',
  online_ordering_enabled: 'true',
  delivery_enabled: 'true',
  delivery_charge: '30',
  free_delivery_above: '500',
  delivery_service_areas: 'Nandyal (518501), NK Road, Near Sai Baba Mandir, Town Center',
  cod_enabled: 'true',
  cash_on_pickup_enabled: 'true',
  prep_time_small_mins: '10',
  prep_time_medium_mins: '15',
  prep_time_large_mins: '25',
  printer_mode: 'browser',
  printer_bridge_url: 'http://localhost:9100',
  customer_printer_name: 'Thermal-80mm-Counter',
  kitchen_printer_name: 'Thermal-80mm-Kitchen',
  paper_width: '80mm',
  auto_print_both: 'true',
  default_language: 'en',
  razorpay_configured: false,
  razorpay_key_id: '',
  whatsapp_configured: false,
  sms_configured: false,
};

const SettingsContext = createContext(null);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [storage, setStorage] = useState({ mode: 'local-sqlite', persistent: true });

  const reloadPublicSettings = useCallback(async () => {
    try {
      const data = await publicFetch('/api/public/config');
      if (data.settings) {
        const merged = { ...DEFAULT_SETTINGS, ...data.settings };
        setSettings(merged);
        await idbSet('public_settings_cache', merged);
      }
      if (data.storage) setStorage(data.storage);
    } catch {
      const cached = await idbGet('public_settings_cache');
      if (cached) setSettings((prev) => ({ ...prev, ...cached }));
    }
  }, []);

  const loadPosSettings = useCallback(async () => {
    try {
      const data = await staffFetch('/api/staff/settings/pos');
      if (data.settings) {
        setSettings((prev) => ({ ...prev, ...data.settings }));
        await idbSet('pos_settings_cache', data.settings);
      }
      if (data.storage) setStorage(data.storage);
    } catch {
      const cached = await idbGet('pos_settings_cache');
      if (cached) setSettings((prev) => ({ ...prev, ...cached }));
    }
  }, []);

  useEffect(() => {
    reloadPublicSettings();
  }, [reloadPublicSettings]);

  const updateOwnerSettings = async (patch) => {
    const data = await staffFetch('/api/staff/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    await reloadPublicSettings();
    return data.settings;
  };

  return (
    <SettingsContext.Provider
      value={{
        settings,
        storage,
        reloadSettings: reloadPublicSettings,
        loadPosSettings,
        updateSettings: updateOwnerSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
