import React, { useMemo, useState } from 'react';
import { FileDown, MessageCircle, Printer, Receipt } from 'lucide-react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { UiButton, UiModal } from '../../shared/ui';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import { formatDateBR } from '../../shared/utils/dates';
import { formatBRL } from '../../shared/utils/money';
import {
  exportCurrentViewAsPdf,
  formatPdfExportFeedback,
  printCurrentViewWithTitle,
} from '../../shared/utils/printDocument';
import { useAccessStore } from '../acesso/accessStore';
import { useCustomersStore } from '../clientes/customersStore';
import { normalizeBrPhoneForWa } from '../whatsapp/whatsappProvider';
import type { PaymentEntry, PaymentMethod, RentalContract } from './types';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  debito: 'Cartão débito',
  credito: 'Cartão crédito',
  transferencia: 'Transferência',
  credito_cliente: 'Crédito cliente',
  dividido: 'Dividido',
};

const OBJECTIVE_LABELS: Record<PaymentEntry['objetivo'], string> = {
  sinal: 'Sinal',
  total: 'Pagamento total',
  saldo: 'Saldo restante',
  caucao: 'Caução / garantia',
};

export function buildRentalReceiptWhatsAppText(
  rental: RentalContract,
  companyName: string,
  printFooter?: string
): string {
  const lines: string[] = [
    `*RECIBO DE PAGAMENTO — ${companyName}*`,
    `Contrato: *${rental.numero}*`,
    `Cliente: ${rental.clienteNome}`,
    `Evento: ${formatDateBR(rental.dataEvento)} · Devolução: ${formatDateBR(rental.dataDevolucaoPrevista)}`,
    '',
    '*Pagamentos registrados:*',
  ];

  if (rental.pagamentos.length === 0) {
    lines.push('• Nenhum pagamento registrado até o momento.');
  } else {
    for (const pg of rental.pagamentos) {
      const parcelas = pg.parcelas && pg.parcelas > 1 ? ` (${pg.parcelas}x)` : '';
      lines.push(
        `• ${formatDateBR(pg.data)} · ${OBJECTIVE_LABELS[pg.objetivo]} · ${METHOD_LABELS[pg.metodo]}${parcelas}: *${formatBRL(pg.valorCents)}*`
      );
    }
  }

  lines.push('');
  lines.push(`Valor total do contrato: ${formatBRL(rental.totalCents)}`);
  lines.push(`Total pago: *${formatBRL(rental.valorPagoCents)}*`);
  lines.push(`Saldo restante: *${formatBRL(rental.saldoCents)}*`);
  if (rental.caucaoCents > 0) {
    lines.push(`Caução prevista: ${formatBRL(rental.caucaoCents)}`);
  }

  if (printFooter?.trim()) {
    lines.push('', printFooter.trim());
  }

  return lines.join('\n');
}

export function buildRentalReceiptWhatsAppUrl(phone: string, message: string): string {
  const clean = normalizeBrPhoneForWa(phone);
  const encoded = encodeURIComponent(message);
  return clean ? `https://wa.me/${clean}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export const RentalPaymentReceiptModal: React.FC<{
  open: boolean;
  rental: RentalContract | null;
  onClose: () => void;
  onNotify?: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ open, rental, onClose, onNotify }) => {
  const company = useAccessStore((s) => s.company);
  const printHeader = useAccessStore((s) => s.printHeader);
  const printFooter = useAccessStore((s) => s.printFooter);
  const customers = useCustomersStore((s) => s.customers);
  const [printFormat, setPrintFormat] = useState<'80mm' | 'a4'>('80mm');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<{
    message: string;
    tone: 'info' | 'success' | 'warning';
  } | null>(null);

  const companyName = resolveCompanyDisplayName(company.nomeFantasia);
  const logoUrl = getSafeCompanyLogoUrl(company.logoDataUrl);

  const clientPhone = useMemo(() => {
    if (!rental) return '';
    if (rental.clienteTelefone?.trim()) return rental.clienteTelefone;
    const matched = customers.find((c) => c.id === rental.clienteId);
    return matched?.telefone ?? '';
  }, [rental, customers]);

  const whatsAppUrl = useMemo(() => {
    if (!rental) return 'https://wa.me/';
    const text = buildRentalReceiptWhatsAppText(rental, companyName, printFooter);
    return buildRentalReceiptWhatsAppUrl(clientPhone, text);
  }, [rental, companyName, printFooter, clientPhone]);

  if (!open || !rental) return null;

  return (
    <UiModal
      open={open}
      onClose={onClose}
      title={`Recibo de pagamento · ${rental.numero}`}
      subtitle="Escolha impressão térmica (80mm), A4 ou envie diretamente pelo WhatsApp."
      maxWidthClass={printFormat === 'a4' ? 'max-w-[36rem]' : 'max-w-[28rem]'}
      hideHeaderOnPrint
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 ld-no-print">
          <div className="inline-flex rounded-xl border border-[#DCE3F2] bg-[#F5F8FE] p-1 gap-1">
            <button
              type="button"
              onClick={() => setPrintFormat('80mm')}
              className={`px-2.5 py-1 rounded-lg text-[0.72rem] font-semibold cursor-pointer ${
                printFormat === '80mm'
                  ? 'bg-[#163BB8] text-white'
                  : 'text-[#526082] hover:text-[#0E1A3B]'
              }`}
            >
              Térmica 80mm
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat('a4')}
              className={`px-2.5 py-1 rounded-lg text-[0.72rem] font-semibold cursor-pointer ${
                printFormat === 'a4'
                  ? 'bg-[#163BB8] text-white'
                  : 'text-[#526082] hover:text-[#0E1A3B]'
              }`}
            >
              Folha A4
            </button>
          </div>
          <span className="inline-flex items-center gap-1 text-[0.72rem] text-[#526082]">
            <Receipt className="w-3.5 h-3.5 text-[#163BB8]" />
            {rental.pagamentos.length} lançamento(s)
          </span>
        </div>

        <div
          className={`font-mono text-[0.74rem] bg-[#F5F8FE] border border-dashed border-[#B9C7E6] rounded-xl p-4 space-y-2 text-[#0E1A3B] ${
            printFormat === '80mm' ? 'ld-print-thermal' : 'ld-print-keep'
          }`}
        >
          <div className="text-center space-y-0.5">
            {logoUrl && (
              <img
                src={logoUrl}
                alt={companyName}
                className="h-10 max-w-[120px] object-contain mx-auto mb-1"
              />
            )}
            <p className="font-bold text-[0.88rem]">{companyName}</p>
            {company.documento && (
              <p className="text-[0.66rem] text-[#526082]">CNPJ/CPF: {company.documento}</p>
            )}
            {(company.endereco || company.telefone) && (
              <p className="text-[0.64rem] text-[#526082]">
                {[company.endereco, company.telefone].filter(Boolean).join(' · ')}
              </p>
            )}
            {printHeader.trim() && (
              <p className="text-[0.66rem] font-semibold pt-0.5 whitespace-pre-line">
                {printHeader}
              </p>
            )}
          </div>

          <div className="border-t border-dashed border-[#94A3B8] pt-2 text-[0.68rem] space-y-0.5 break-words">
            <p className="text-center font-bold uppercase tracking-[0.04em]">
              Recibo de Pagamento de Locação
            </p>
            <p>
              Contrato: <strong>{rental.numero}</strong>
            </p>
            <p>
              Cliente: <strong>{rental.clienteNome}</strong>
              {clientPhone ? ` · ${clientPhone}` : ''}
            </p>
            <p>
              Evento: {formatDateBR(rental.dataEvento)} · Devolução:{' '}
              {formatDateBR(rental.dataDevolucaoPrevista)}
            </p>
          </div>

          <div className="border-t border-dashed border-[#94A3B8] pt-2 space-y-1">
            <p className="text-[0.66rem] font-bold uppercase text-[#526082]">
              Histórico de recebimentos
            </p>
            {rental.pagamentos.length === 0 ? (
              <p className="text-[0.68rem] text-[#526082]">Nenhum pagamento registrado.</p>
            ) : (
              rental.pagamentos.map((pg) => (
                <div
                  key={pg.id}
                  className="flex items-start justify-between gap-2 text-[0.7rem]"
                >
                  <div className="min-w-0 flex-1 break-words">
                    <p className="font-semibold">
                      {OBJECTIVE_LABELS[pg.objetivo]} · {METHOD_LABELS[pg.metodo]}
                      {pg.parcelas && pg.parcelas > 1 ? ` (${pg.parcelas}x)` : ''}
                    </p>
                    <p className="text-[0.64rem] text-[#526082]">
                      {formatDateBR(pg.data)}
                      {pg.referencia ? ` · Ref. ${pg.referencia}` : ''}
                      {pg.trocoCents && pg.trocoCents > 0
                        ? ` · Troco ${formatBRL(pg.trocoCents)}`
                        : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold ld-tabular">
                    {formatBRL(pg.valorCents)}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-dashed border-[#94A3B8] pt-2 space-y-0.5 text-[0.72rem]">
            <div className="flex justify-between">
              <span>Valor total do contrato</span>
              <span className="ld-tabular">{formatBRL(rental.totalCents)}</span>
            </div>
            <div className="flex justify-between font-bold text-[#15803D]">
              <span>TOTAL PAGO</span>
              <span className="ld-tabular">{formatBRL(rental.valorPagoCents)}</span>
            </div>
            <div className="flex justify-between font-bold text-[0.8rem] pt-0.5">
              <span>SALDO RESTANTE</span>
              <span className="ld-tabular">{formatBRL(rental.saldoCents)}</span>
            </div>
            {rental.caucaoCents > 0 && (
              <div className="flex justify-between text-[0.68rem] text-[#526082]">
                <span>Caução / garantia prevista</span>
                <span className="ld-tabular">{formatBRL(rental.caucaoCents)}</span>
              </div>
            )}
          </div>

          <div className="border-t border-dashed border-[#94A3B8] pt-2 text-center space-y-0.5">
            <p className="text-[0.64rem] font-semibold">
              RECIBO SIMPLES DE QUITAÇÃO PARCIAL / TOTAL — SEM VALOR FISCAL
            </p>
            {printFooter.trim() && (
              <p className="text-[0.64rem] text-[#526082] whitespace-pre-line">
                {printFooter}
              </p>
            )}
          </div>
        </div>

        {pdfFeedback && !onNotify && (
          <p
            className={`text-[0.74rem] font-medium px-3 py-1.5 rounded-lg border ld-no-print ${
              pdfFeedback.tone === 'success'
                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                : pdfFeedback.tone === 'warning'
                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                : 'bg-[#EEF4FF] border-[#C7D7FE] text-[#1E3A8A]'
            }`}
          >
            {pdfFeedback.message}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1 ld-no-print">
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3.5 rounded-xl border border-[#86EFAC] bg-[#E7F8EE] text-[#15803D] hover:bg-[#DCFCE7] text-[0.78rem] font-bold inline-flex items-center gap-1.5"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp
          </a>
          <UiButton
            variant="outline"
            size="sm"
            onClick={() =>
              printCurrentViewWithTitle(
                `Recibo_${rental.numero}_${rental.clienteNome}`,
                printFormat === 'a4' ? 'a4-portrait' : 'thermal-80mm'
              )
            }
          >
            <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
            Imprimir ({printFormat === 'a4' ? 'A4' : '80mm'})
          </UiButton>
          <UiButton
            variant="gold"
            size="sm"
            disabled={exportingPdf}
            onClick={() => {
              if (exportingPdf) return;
              setExportingPdf(true);
              setPdfFeedback(null);
              void exportCurrentViewAsPdf(
                `Recibo_${rental.numero}_${rental.clienteNome}`,
                printFormat === 'a4' ? 'a4-portrait' : 'thermal-80mm'
              )
                .then((result) => {
                  const feedback = formatPdfExportFeedback(result);
                  if (feedback) {
                    if (onNotify) {
                      onNotify(feedback.message, feedback.tone);
                    } else {
                      setPdfFeedback(feedback);
                    }
                  }
                })
                .finally(() => setExportingPdf(false));
            }}
          >
            <FileDown className="w-3.5 h-3.5" />
            {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
          </UiButton>
          <UiButton variant="secondary" size="sm" onClick={onClose}>
            Fechar
          </UiButton>
        </div>
      </div>
    </UiModal>
  );
};
