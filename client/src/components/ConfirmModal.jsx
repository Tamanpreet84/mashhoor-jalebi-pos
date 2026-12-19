import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  children,
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-[#FFFDF8] border border-[#D97706]/30 shadow-2xl overflow-hidden animate-fade-up">
        <div className="flex items-center justify-between px-5 py-4 bg-[#5B0E14] text-[#FDF6E7]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#F59E0B]" />
            <h3 className="font-bold text-base">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-white/10 text-[#FDF6E7]/80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#4A2511] leading-relaxed">{message}</p>
          {children}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl border border-[#4A2511]/20 text-sm font-semibold text-[#4A2511] hover:bg-[#F6E9CE] cursor-pointer min-h-[44px]"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={loading}
              className={`px-4 py-2.5 rounded-xl text-sm font-bold text-white cursor-pointer min-h-[44px] disabled:opacity-60 ${
                danger
                  ? 'bg-red-700 hover:bg-red-800'
                  : 'bg-[#5B0E14] hover:bg-[#43090E]'
              }`}
            >
              {loading ? '...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
