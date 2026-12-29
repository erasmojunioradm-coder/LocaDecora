import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { UiButton, UiInput, UiModal, UiSelect } from '../../../shared/ui';
import { PixQrCodeSvg } from '../../../shared/ui/PixQrCodeSvg';
import { formatBRL, parseBRLToCents } from '../../../shared/utils/money';
import { buildPixBrCodeResult } from '../../../shared/utils/pix';
import { DEFAULT_COMPANY_DISPLAY_NAME } from '../../../config/brand.config';
import type { CompanyInfo } from '../../acesso/types';
import { playPdvBeep } from '../pdvSound';
import type { PdvPaymentLine, PdvPaymentMethod } from '../types';

export interface PdvPaymentModalProps {
  open: boolean;
  totalCents: number;
  company: CompanyInfo;
  notaExterna: string;
  onChangeNotaExterna: (value: string) => void;
  onClose: () => void;
  onConfirm: (pagamentos: PdvPaymentLine[]) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}

export const PdvPaymentModal: React.FC<PdvPaymentModalProps> = ({
  open,
  totalCents,
  company,
  notaExterna,
  onChangeNotaExterna,
  onClose,
  onConfirm,
  onNotify,
}) => {
  const [payMethod1, setPayMethod1] = useState<PdvPaymentMethod>('pix');
  const [payMethod2, setPayMethod2] = useState<PdvPaymentMethod>('credito');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [payPart1Reais, setPayPart1Reais] = useState('0');
  const [cashReceivedReais, setCashReceivedReais] = useState('');
  const [pixCopied, setPixCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setPayPart1Reais((totalCents / 100).toFixed(2));
      setCashReceivedReais('');
      setPixCopied(false);
    }
  }, [open, totalCents]);

  const splitPart1Cents = splitEnabled
    ? Math.max(0, Math.min(totalCents, Math.round((Number(payPart1Reais.replace(',', '.')) || 0) * 100)))
    : totalCents;
  const splitPart2Cents = Math.max(0, totalCents - splitPart1Cents);
  const showPixQr =
    payMethod1 === 'pix' || (splitEnabled && payMethod2 === 'pix' && splitPart2Cents > 0);
  const pixAmountCents = !splitEnabled
    ? totalCents
    : payMethod1 === 'pix' && payMethod2 === 'pix'
    ? totalCents
    : payMethod1 === 'pix'
    ? splitPart1Cents
    : payMethod2 === 'pix'
    ? splitPart2Cents
    : totalCents;

  const pixResult = buildPixBrCodeResult({
    chavePix: company.chavePix,
    valorCents: pixAmountCents,
    ref: 'LDPDV',
    merchantName:
      company.nomeFantasia?.trim() ||
      company.razaoSocial?.trim() ||
      DEFAULT_COMPANY_DISPLAY_NAME,
    merchantCity: company.cidade,
    merchantAddressFallback: company.endereco,
  });

  useEffect(() => {
    setPixCopied(false);
  }, [open, pixAmountCents, payMethod1, payMethod2, splitEnabled]);

  const handleCopyPix = async () => {
    if (!pixResult.ok) return;
    try {
      await navigator.clipboard?.writeText(pixResult.payload);
      setPixCopied(true);
      onNotify('Código Pix copia e cola copiado!', 'success');
      window.setTimeout(() => setPixCopied(false), 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente. Selecione e copie o código.', 'warning');
    }
  };

  const cashDueCents = !splitEnabled
    ? payMethod1 === 'dinheiro'
      ? totalCents
      : 0
    : (payMethod1 === 'dinheiro' ? splitPart1Cents : 0) +
      (payMethod2 === 'dinheiro' && splitPart2Cents > 0 ? splitPart2Cents : 0);
  const hasCashPayment = cashDueCents > 0;
  const cashReceivedTrimmed = cashReceivedReais.trim();
  const parsedCashReceivedCents =
    cashReceivedTrimmed === '' ? cashDueCents : parseBRLToCents(cashReceivedTrimmed);
  const cashReceivedInvalid =
    hasCashPayment && cashReceivedTrimmed !== '' && parsedCashReceivedCents === null;
  const cashShortageCents =
    hasCashPayment && parsedCashReceivedCents !== null && parsedCashReceivedCents < cashDueCents
      ? cashDueCents - parsedCashReceivedCents
      : 0;
  const cashChangeCents =
    hasCashPayment && parsedCashReceivedCents !== null && parsedCashReceivedCents > cashDueCents
      ? parsedCashReceivedCents - cashDueCents
      : 0;
  const quickCashBills = [2000, 5000, 10000, 20000].filter((cents) => cents > cashDueCents);

  const handleSubmit = () => {
    if (cashReceivedInvalid) {
      playPdvBeep('error');
      onNotify('Informe um valor recebido em dinheiro válido.', 'warning');
      return;
    }
    if (cashShortageCents > 0) {
      playPdvBeep('error');
      onNotify(
        `Valor recebido em dinheiro insuficiente. Faltam ${formatBRL(cashShortageCents)}.`,
        'warning'
      );
      return;
    }

    const pagamentos: PdvPaymentLine[] =
      splitEnabled && splitPart2Cents > 0
        ? [
            {
              metodo: payMethod1,
              valorCents:
                payMethod1 === 'dinheiro' ? splitPart1Cents + cashChangeCents : splitPart1Cents,
              ...(payMethod1 === 'dinheiro' && cashChangeCents > 0
                ? { trocoCents: cashChangeCents }
                : {}),
            },
            {
              metodo: payMethod2,
              valorCents:
                payMethod1 !== 'dinheiro' && payMethod2 === 'dinheiro'
                  ? splitPart2Cents + cashChangeCents
                  : splitPart2Cents,
              ...(payMethod1 !== 'dinheiro' && payMethod2 === 'dinheiro' && cashChangeCents > 0
                ? { trocoCents: cashChangeCents }
                : {}),
            },
          ]
        : [
            {
              metodo: payMethod1,
              valorCents:
                payMethod1 === 'dinheiro' ? totalCents + cashChangeCents : totalCents,
              ...(payMethod1 === 'dinheiro' && cashChangeCents > 0
                ? { trocoCents: cashChangeCents }
                : {}),
            },
          ];

    onConfirm(pagamentos);
  };

  return (
    <UiModal open={open} title={`Finalizar pagamento · ${formatBRL(totalCents)}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <UiSelect
            label="Forma principal"
            value={payMethod1}
            onChange={(e) => setPayMethod1(e.target.value as PdvPaymentMethod)}
            options={[
              { value: 'pix', label: 'Pix (BR Code)' },
              { value: 'dinheiro', label: 'Dinheiro' },
              { value: 'debito', label: 'Cartão Débito' },
              { value: 'credito', label: 'Cartão Crédito' },
              { value: 'transferencia', label: 'Transferência' },
              { value: 'vale_cliente', label: 'Crédito / Vale' },
              { value: 'crediario', label: 'Crediário / Fiado' },
            ]}
          />
          <UiInput
            label="Nº nota externa (opcional)"
            value={notaExterna}
            onChange={(e) => onChangeNotaExterna(e.target.value)}
            placeholder="Opcional"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-[0.76rem] font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={splitEnabled}
            onChange={(e) => setSplitEnabled(e.target.checked)}
            className="accent-[#163BB8]"
          />
          Pagamento dividido (2 formas)
        </label>

        {splitEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <UiInput
              label="Valor na 1ª forma (R$)"
              value={payPart1Reais}
              onChange={(e) => setPayPart1Reais(e.target.value)}
            />
            <UiSelect
              label="2ª forma"
              value={payMethod2}
              onChange={(e) => setPayMethod2(e.target.value as PdvPaymentMethod)}
              options={[
                { value: 'credito', label: 'Cartão Crédito' },
                { value: 'debito', label: 'Cartão Débito' },
                { value: 'dinheiro', label: 'Dinheiro' },
                { value: 'pix', label: 'Pix' },
              ]}
            />
          </div>
        )}

        {hasCashPayment && (
          <div className="rounded-xl bg-[#F5F8FE] border border-[#DCE3F2] p-3 space-y-2.5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="flex-1 min-w-[10rem]">
                <UiInput
                  label={`Valor recebido em dinheiro (a pagar: ${formatBRL(cashDueCents)})`}
                  placeholder={`Exato: ${(cashDueCents / 100).toFixed(2).replace('.', ',')}`}
                  inputMode="decimal"
                  value={cashReceivedReais}
                  onChange={(e) => setCashReceivedReais(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1 pb-0.5">
                <button
                  type="button"
                  onClick={() => setCashReceivedReais('')}
                  className={`rounded-lg border px-2 py-1 text-[0.68rem] font-bold transition-colors cursor-pointer ${
                    cashReceivedTrimmed === ''
                      ? 'bg-[#163BB8] border-[#163BB8] text-white'
                      : 'bg-white border-[#CED8EC] text-[#2E3D66] hover:border-[#163BB8]'
                  }`}
                >
                  Exato
                </button>
                {quickCashBills.map((cents) => {
                  const formatted = (cents / 100).toFixed(2).replace('.', ',');
                  const active = parsedCashReceivedCents === cents && cashReceivedTrimmed !== '';
                  return (
                    <button
                      key={cents}
                      type="button"
                      onClick={() => setCashReceivedReais(formatted)}
                      className={`rounded-lg border px-2 py-1 text-[0.68rem] font-bold ld-tabular transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#163BB8] border-[#163BB8] text-white'
                          : 'bg-white border-[#CED8EC] text-[#2E3D66] hover:border-[#163BB8]'
                      }`}
                    >
                      {formatBRL(cents).replace(',00', '')}
                    </button>
                  );
                })}
              </div>
            </div>

            {cashReceivedInvalid ? (
              <p className="text-[0.72rem] font-bold text-[#B91C1C]">
                Digite um valor válido (ex.: 50,00).
              </p>
            ) : cashShortageCents > 0 ? (
              <div className="rounded-lg bg-[#FEE2E2] border border-[#FECACA] px-2.5 py-1.5 flex items-center justify-between text-[0.76rem] text-[#991B1B]">
                <span className="font-semibold">Valor insuficiente · faltam</span>
                <strong className="text-[0.95rem] ld-tabular">{formatBRL(cashShortageCents)}</strong>
              </div>
            ) : (
              <div className="rounded-lg bg-[#0E1A3B] px-3 py-2 flex items-center justify-between text-white">
                <span className="text-[0.74rem] font-semibold opacity-85">
                  {cashChangeCents > 0 ? 'Troco a devolver' : 'Valor exato (sem troco)'}
                </span>
                <strong className="text-[1.15rem] font-extrabold text-[#F3DC9F] ld-tabular">
                  {formatBRL(cashChangeCents)}
                </strong>
              </div>
            )}
          </div>
        )}

        {showPixQr && (
          pixResult.ok ? (
            <div className="rounded-xl bg-[#E7F8EE] border border-[#BBF7D0] p-3 flex flex-col sm:flex-row items-center gap-3 text-[0.74rem] text-[#14532D]">
              <div className="p-1.5 rounded-lg bg-white border border-[#86EFAC] flex items-center justify-center shrink-0">
                <PixQrCodeSvg value={pixResult.payload} size={108} />
              </div>
              <div className="min-w-0 flex-1 w-full">
                <p className="font-bold text-[#0E1A3B]">
                  Pix Copia e Cola · <span className="text-[#15803D] ld-tabular">{formatBRL(pixAmountCents)}</span>
                </p>
                <p className="text-[0.68rem] text-[#166534] mt-0.5">
                  Recebedor: {pixResult.merchantName} · {pixResult.merchantCity}
                </p>
                <p className="text-[0.64rem] font-mono break-all text-[#166534]/90 bg-white/70 border border-[#BBF7D0] rounded-lg px-2 py-1 mt-1.5 max-h-14 overflow-auto">
                  {pixResult.payload}
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyPix()}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white px-2.5 py-1 text-[0.72rem] font-bold transition-colors cursor-pointer"
                >
                  {pixCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {pixCopied ? 'Código copiado!' : 'Copiar código Pix'}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#FEF3C7] border border-[#FDE68A] p-2.5 text-[0.68rem] text-[#92400E]">
              <p className="font-bold">Chave Pix não cadastrada ou inválida</p>
              <p>{pixResult.error}</p>
            </div>
          )
        )}

        <div className="flex justify-end gap-2">
          <UiButton variant="secondary" onClick={onClose}>Cancelar</UiButton>
          <UiButton variant="gold" onClick={handleSubmit}>Confirmar recebimento</UiButton>
        </div>
      </div>
    </UiModal>
  );
};
