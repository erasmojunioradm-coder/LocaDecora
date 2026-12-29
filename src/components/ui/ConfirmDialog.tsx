import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { create } from 'zustand';

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
}

interface ConfirmDialogState {
  current: ConfirmDialogOptions | null;
  openConfirm: (options: ConfirmDialogOptions) => void;
  closeConfirm: () => void;
}

export const useConfirmDialogStore = create<ConfirmDialogState>((set) => ({
  current: null,
  openConfirm: (options) => set({ current: options }),
  closeConfirm: () => set({ current: null }),
}));

/**
 * Abre o diálogo global de confirmação antes de qualquer exclusão.
 * Uso: requestConfirmDelete({ title: 'Excluir produto?', message: '...', onConfirm: () => ... })
 */
export function requestConfirmDelete(options: ConfirmDialogOptions): void {
  useConfirmDialogStore.getState().openConfirm(options);
}

export const GlobalConfirmDialog: React.FC = () => {
  const current = useConfirmDialogStore((s) => s.current);
  const closeConfirm = useConfirmDialogStore((s) => s.closeConfirm);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmBusyRef = useRef(false);

  useEffect(() => {
    if (!current) {
      confirmBusyRef.current = false;
      return;
    }
    const focusTimer = window.setTimeout(() => {
      cancelBtnRef.current?.focus();
    }, 10);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeConfirm();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [current, closeConfirm]);

  if (!current) return null;

  const handleConfirm = async () => {
    if (confirmBusyRef.current) return;
    confirmBusyRef.current = true;
    const action = current.onConfirm;
    closeConfirm();
    try {
      await action();
    } finally {
      confirmBusyRef.current = false;
    }
  };

  return (
    <div
      className="ld-backdrop-enter fixed inset-0 z-[100] flex items-center justify-center bg-[#071342]/60 backdrop-blur-[2px] p-4 ld-no-print"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ld-confirm-title"
      aria-describedby="ld-confirm-message"
    >
      <div className="ld-animate-in w-full max-w-[26rem] bg-white rounded-2xl border border-[#DCE3F2] shadow-2xl overflow-hidden">
        <div className="p-5 flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#FEE2E2] border border-[#FECACA] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-[#DC2626]" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="ld-confirm-title" className="text-[0.98rem] font-bold text-[#0E1A3B]">
              {current.title ?? 'Confirmar exclusão'}
            </h2>
            <p id="ld-confirm-message" className="text-[0.8rem] text-[#526082] mt-1 leading-relaxed">
              {current.message}
            </p>
          </div>
        </div>
        <div className="px-5 py-3.5 bg-[#F5F8FE] border-t border-[#DCE3F2] flex items-center justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={closeConfirm}
            className="h-9 px-4 rounded-xl text-[0.8rem] font-semibold bg-white border border-[#CED8EC] text-[#0E1A3B] hover:bg-[#F1F5FC] transition-colors cursor-pointer"
          >
            {current.cancelLabel ?? 'Não, cancelar'}
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            className="h-9 px-4 rounded-xl text-[0.8rem] font-bold bg-[#DC2626] hover:bg-[#B91C1C] text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {current.confirmLabel ?? 'Sim, excluir'}
          </button>
        </div>
      </div>
    </div>
  );
};
