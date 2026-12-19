import { Printer, Receipt, ChefHat, X, CheckCircle2, Zap } from 'lucide-react';
import CustomerReceipt from './CustomerReceipt.jsx';
import KitchenReceipt from './KitchenReceipt.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { usePrint } from '../../context/PrintContext.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';

export default function PrintModal({ order, onClose, onNewOrder }) {
  const { settings } = useSettings();
  const { triggerPrint } = usePrint();
  const { t } = useLanguage();

  if (!order) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl bg-[#FDF6E7] border border-[#D97706]/30 shadow-2xl overflow-hidden animate-fade-up">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 bg-[#5B0E14] text-[#FDF6E7]">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#F59E0B] shrink-0" />
            <div>
              <h2 className="font-bold text-base sm:text-lg leading-tight">
                {t.receipt.modalTitle}
              </h2>
              <p className="text-xs text-[#FDE68A]">
                {order.order_number} • {order.bill_number} • {order.display_date} {order.display_time}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-[#FDF6E7] cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-3 bg-[#F6E9CE] border-b border-[#D97706]/25">
          <button
            type="button"
            onClick={() => triggerPrint(order, 'customer')}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#FFFDF8] text-[#3B1E10] border border-[#4A2511]/20 text-xs sm:text-sm font-bold shadow-xs cursor-pointer min-h-[42px]"
          >
            <Receipt className="w-4 h-4 text-[#5B0E14]" />
            {t.receipt.printCustomer}
          </button>

          <button
            type="button"
            onClick={() => triggerPrint(order, 'kitchen')}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#FFFDF8] text-[#3B1E10] border border-[#4A2511]/20 text-xs sm:text-sm font-bold shadow-xs cursor-pointer min-h-[42px]"
          >
            <ChefHat className="w-4 h-4 text-[#D97706]" />
            {t.receipt.printKitchen}
          </button>

          <button
            type="button"
            onClick={() => triggerPrint(order, 'both')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDF6E7] text-xs sm:text-sm font-bold shadow-sm cursor-pointer min-h-[42px]"
          >
            <Printer className="w-4 h-4 text-[#F59E0B]" />
            {t.receipt.printBoth}
          </button>

          {settings?.printer_mode === 'bridge' && (
            <button
              type="button"
              onClick={() => triggerPrint(order, 'both', { forceBridge: true })}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer min-h-[42px]"
            >
              <Zap className="w-4 h-4" />
              {t.receipt.silentPrintBoth}
            </button>
          )}

          {onNewOrder && (
            <button
              type="button"
              onClick={onNewOrder}
              className="ml-auto px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#3B1E10] text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer min-h-[42px]"
            >
              {t.receipt.newOrder}
            </button>
          )}
        </div>

        {/* Dual Receipt Preview */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div className="space-y-2.5">
              <div className="flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#5B0E14]">
                <Receipt className="w-4 h-4" />
                {t.receipt.customerReceipt} ({settings?.paper_width || '80mm'})
              </div>
              <CustomerReceipt order={order} settings={settings} />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#9A3412]">
                <ChefHat className="w-4 h-4" />
                {t.receipt.kitchenReceipt} ({settings?.paper_width || '80mm'})
              </div>
              <KitchenReceipt order={order} settings={settings} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
