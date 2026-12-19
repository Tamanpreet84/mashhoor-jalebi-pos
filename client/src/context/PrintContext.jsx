import { createContext, useCallback, useContext, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { useSettings } from './SettingsContext.jsx';
import CustomerReceipt from '../components/receipts/CustomerReceipt.jsx';
import KitchenReceipt from '../components/receipts/KitchenReceipt.jsx';

const PrintContext = createContext(null);

export function PrintProvider({ children }) {
  const { settings } = useSettings();
  const [printJob, setPrintJob] = useState(null);
  const [toast, setToast] = useState(null);

  const showNotice = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => {
      setToast((curr) => (curr ? null : null));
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
      const useBridge =
        options.forceBridge || settings?.printer_mode === 'bridge';

      if (useBridge) {
        try {
          await apiFetch(`/api/print/bridge/${order.id}`, {
            method: 'POST',
            body: JSON.stringify({ slip: mode }),
          });
          showNotice(
            `Sent ${mode} slip to 80mm Silent Print Bridge (${order.order_number})`,
            'success'
          );
          return { via: 'bridge' };
        } catch (err) {
          showNotice(
            `${err.message} Falling back to browser thermal print dialog.`,
            'warning'
          );
        }
      }

      browserPrint(order, mode);
      return { via: 'browser' };
    },
    [browserPrint, settings?.printer_mode, showNotice]
  );

  return (
    <PrintContext.Provider value={{ triggerPrint, browserPrint, toast, setToast }}>
      {children}

      {/* Top-level thermal print portal (hidden on screen, sole output in @media print) */}
      <div id="thermal-print-root" aria-hidden="true">
        {printJob?.order && (printJob.mode === 'customer' || printJob.mode === 'both') && (
          <CustomerReceipt order={printJob.order} settings={settings} forPrint />
        )}
        {printJob?.order && printJob.mode === 'both' && (
          <div className="thermal-page-break" />
        )}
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
