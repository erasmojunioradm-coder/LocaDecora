import React, { useEffect, useState } from 'react';
import { FileDown, MessageCircle, Printer } from 'lucide-react';
import { UiButton, UiInput, UiModal } from '../../../shared/ui';
import { resolveCompanyDisplayName } from '../../../config/brand.config';
import { formatBRL } from '../../../shared/utils/money';
import { getSafeCompanyLogoUrl } from '../../../shared/utils/companyLogo';
import {
  exportCurrentViewAsPdf,
  formatPdfExportFeedback,
  printCurrentViewWithTitle,
} from '../../../shared/utils/printDocument';
import type { CompanyInfo } from '../../acesso/types';
import type { Customer } from '../../clientes/types';
import {
  buildPdvReceiptWhatsAppText,
  buildPdvReceiptWhatsAppUrl,
} from '../pdvReceiptWhatsApp';
import type { PdvSale } from '../types';

export interface PdvReceiptModalProps {
  sale: PdvSale | null;
  company: CompanyInfo;
  customers: Customer[];
  printFormat: '80mm' | 'a4';
  printHeader: string;
  printFooter: string;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}

export const PdvReceiptModal: React.FC<PdvReceiptModalProps> = ({
  sale,
  company,
  customers,
  printFormat,
  printHeader,
  printFooter,
  onClose,
  onNotify,
}) => {
  const [receiptPhone, setReceiptPhone] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!sale) {
      setReceiptPhone('');
      return;
    }
    const targetName = sale.clienteNome.trim().toLowerCase();
    const matchedCustomer = customers.find(
      (c) => !c.anonimizado && c.nome.trim().toLowerCase() === targetName
    );
    setReceiptPhone(matchedCustomer?.telefone || '');
  }, [sale, customers]);

  const handleSendWhatsApp = () => {
    if (!sale) return;
    const text = buildPdvReceiptWhatsAppText(
      sale,
      resolveCompanyDisplayName(company.nomeFantasia),
      printFooter
    );
    const url = buildPdvReceiptWhatsAppUrl(receiptPhone, text);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
    onNotify(
      receiptPhone.replace(/\D/g, '').length >= 10
        ? 'Abrindo WhatsApp com o comprovante para o cliente.'
        : 'Abrindo WhatsApp — escolha o contato para enviar o comprovante.',
      'info'
    );
  };

  return (
    <UiModal
      open={Boolean(sale)}
      title={`Cupom NÃO FISCAL (${printFormat === 'a4' ? 'A4' : '80mm'})`}
      onClose={onClose}
      maxWidthClass={printFormat === 'a4' ? 'max-w-[34rem]' : 'max-w-[26rem]'}
      hideHeaderOnPrint
    >
      {sale && (
        <div className="space-y-3">
          <div
            className={`font-mono text-[0.74rem] bg-[#F5F8FE] border border-dashed border-[#B9C7E6] rounded-xl p-4 space-y-1.5 text-[#0E1A3B] ${
              printFormat === '80mm' ? 'ld-print-thermal' : 'ld-print-keep'
            }`}
          >
            <div className="text-center space-y-0.5">
              {getSafeCompanyLogoUrl(company.logoDataUrl) && (
                <img
                  src={getSafeCompanyLogoUrl(company.logoDataUrl)!}
                  alt={resolveCompanyDisplayName(company.nomeFantasia)}
                  className="h-10 max-w-[120px] object-contain mx-auto mb-1"
                />
              )}
              <p className="font-bold text-[0.88rem]">{resolveCompanyDisplayName(company.nomeFantasia)}</p>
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

            <div className="border-t border-dashed border-[#94A3B8] pt-1.5 text-[0.68rem] space-y-0.5 break-words">
              <p className="text-center font-bold">
                {sale.numero} · {sale.dataHora}
              </p>
              <p>Cliente: <strong>{sale.clienteNome}</strong></p>
              <p>Operador: {sale.operador}</p>
            </div>

            <div className="border-t border-dashed border-[#94A3B8] pt-1.5 space-y-1">
              {sale.itens.map((i) => {
                const lineGross = i.valorUnitarioCents * i.quantidade;
                const lineNet = Math.max(0, lineGross - Math.max(0, i.descontoCents));
                return (
                  <div key={`${i.productId}-${i.codigo}`} className="flex items-start justify-between gap-2">
                    <span className="min-w-0 flex-1 break-words">
                      {i.quantidade}x {i.nome}
                      {i.descontoCents > 0 && (
                        <span className="block text-[0.64rem] text-[#526082]">
                          desc. item: -{formatBRL(i.descontoCents)}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 ld-tabular font-semibold">
                      {formatBRL(lineNet)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-dashed border-[#94A3B8] pt-1.5 space-y-0.5 text-[0.72rem]">
              {(sale.descontoGeralCents > 0 ||
                sale.itens.some((i) => i.descontoCents > 0)) && (
                <>
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="ld-tabular">{formatBRL(sale.subtotalCents)}</span>
                  </div>
                  {sale.descontoGeralCents > 0 && (
                    <div className="flex justify-between">
                      <span>Desconto geral</span>
                      <span className="ld-tabular">-{formatBRL(sale.descontoGeralCents)}</span>
                    </div>
                  )}
                </>
              )}
              <div className="flex justify-between font-bold text-[0.84rem] pt-0.5">
                <span>TOTAL</span>
                <span className="ld-tabular">{formatBRL(sale.totalCents)}</span>
              </div>
            </div>

            {sale.pagamentos.length > 0 && (
              <div className="border-t border-dashed border-[#94A3B8] pt-1.5 space-y-0.5 text-[0.68rem]">
                {sale.pagamentos.map((pg, idx) => (
                  <div key={`${pg.metodo}-${idx}`} className="flex justify-between gap-2">
                    <span className="uppercase min-w-0 break-words">
                      {pg.metodo.replace('_', ' ')}
                      {pg.parcelas && pg.parcelas > 1 ? ` (${pg.parcelas}x)` : ''}
                    </span>
                    <span className="ld-tabular shrink-0 text-right">
                      {formatBRL(pg.valorCents)}
                      {pg.trocoCents && pg.trocoCents > 0 ? ` · Troco ${formatBRL(pg.trocoCents)}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-dashed border-[#94A3B8] pt-1.5 text-center space-y-0.5">
              <p className="text-[0.64rem] font-semibold">
                SEM VALOR FISCAL — DOCUMENTO DE CONFERÊNCIA
              </p>
              {printFooter.trim() && (
                <p className="text-[0.64rem] text-[#526082] whitespace-pre-line">
                  {printFooter}
                </p>
              )}
            </div>
          </div>
          <div className="space-y-2.5 ld-no-print">
            <UiInput
              label="WhatsApp do cliente (opcional — vazio abre seletor)"
              placeholder="(11) 99999-9999"
              inputMode="tel"
              value={receiptPhone}
              onChange={(e) => setReceiptPhone(e.target.value)}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <UiButton
                variant="secondary"
                onClick={handleSendWhatsApp}
                className="border-[#86EFAC] bg-[#E7F8EE] text-[#15803D] hover:bg-[#DCFCE7]"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Enviar por WhatsApp
              </UiButton>
              <UiButton
                variant="outline"
                onClick={() =>
                  printCurrentViewWithTitle(
                    `Cupom_${sale.numero}_${sale.clienteNome}`,
                    printFormat === 'a4' ? 'a4-portrait' : 'thermal-80mm'
                  )
                }
              >
                <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
                Imprimir ({printFormat === 'a4' ? 'A4' : '80mm'})
              </UiButton>
              <UiButton
                variant="gold"
                disabled={exportingPdf}
                onClick={() => {
                  if (exportingPdf) return;
                  setExportingPdf(true);
                  void exportCurrentViewAsPdf(
                    `Cupom_${sale.numero}_${sale.clienteNome}`,
                    printFormat === 'a4' ? 'a4-portrait' : 'thermal-80mm'
                  )
                    .then((result) => {
                      const feedback = formatPdfExportFeedback(result);
                      if (feedback) {
                        onNotify(feedback.message, feedback.tone);
                      }
                    })
                    .finally(() => setExportingPdf(false));
                }}
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
              </UiButton>
              <UiButton variant="secondary" onClick={onClose}>Concluir</UiButton>
            </div>
          </div>
        </div>
      )}
    </UiModal>
  );
};
