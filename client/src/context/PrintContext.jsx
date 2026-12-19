import { createContext, useCallback, useContext, useState } from 'react';
import { staffFetch } from '../api/client.js';
import { useSettings } from './SettingsContext.jsx';
import CustomerReceipt from '../components/receipts/CustomerReceipt.jsx';
import KitchenReceipt from '../components/receipts/KitchenReceipt.jsx';

const PrintContext = createContext(null);

export function PrintProvider({ children }) {
  const { settings } = useSettings();
  const [printJob, setPrintJob] = useState(null);
  const [toast, setToast] = useState(null);

  const showNotice = useCallback((message) => {
    setToast({ message, id: Date.now() });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  const browserPrint = useCallback((order, mode = 'both') => {
    setPrintJob({ order, mode });
    setTimeout(() => {
      window.print();
    }, 100);
  }, []);

  const triggerPrint = useCallback(
    async (order, mode = 'both', options = {}) => {
      if (!order) return;
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      const useBridge =
        (options.forceBridge || settings?.printer_mode === 'bridge') && order.id && !order.is_offline_pending && isOnline;

      if (useBridge) {
        try {
          await staffFetch(`/api/staff/print/bridge/${order.id}`, {
            method: 'POST',
            body: JSON.stringify({ slip: mode }),
          });
          showNotice(`Sent ${mode} slip to 80mm Silent Print Bridge (${order.order_number})`);
          return { via: 'bridge' };
        } catch (err) {
          showNotice(`${err.message} Falling back to browser thermal print.`);
        }
      }

      browserPrint(order, mode);
      return { via: 'browser' };
    },
    [browserPrint, settings?.printer_mode, showNotice]
  );

  return (
    <PrintContext.Provider value={{ triggerPrint, browserPrint, toast, showNotice }}>
      {children}

      <div id="thermal-print-root" aria-hidden="true">
        {printJob?.order && (printJob.mode === 'customer' || printJob.mode === 'both') && (
          <CustomerReceipt order={printJob.order} settings={settings} forPrint />
        )}
        {printJob?.order && printJob.mode === 'both' && <div className="thermal-page-break" />}
        {printJob?.order && (printJob.mode === 'kitchen' || printJob.mode === 'both') && (
          <KitchenReceipt order={printJob.order} settings={settings} forPrint />
        )}
      </div>

      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm px-4 py-3 rounded-xl shadow-xl border text-sm font-semibold animate-fade-up bg-[#5B0E14] text-[#FDF6E7] border-[#F59E0B]/40">
          {toast.message}
        </div>
      )}
    </PrintContext.Provider>
  );
}

export function usePrint() {
  const ctx = useContext(PrintContext);
  if (!ctx) throw new Error('usePrint must be used within PrintProvider');
  return ctx;
}
