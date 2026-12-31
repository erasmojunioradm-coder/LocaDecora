import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, FileDown, Mail, MessageCircle, Printer, X } from 'lucide-react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { UiButton } from '../../shared/ui';
import { formatBRL } from '../../shared/utils/money';
import { buildPixBrCodeResult } from '../../shared/utils/pix';
import {
  exportCurrentViewAsPdf,
  formatPdfExportFeedback,
  printCurrentViewWithTitle,
} from '../../shared/utils/printDocument';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import type { RentalRules } from '../acesso/types';
import { useAccessStore } from '../acesso/accessStore';
import { useCustomersStore } from '../clientes/customersStore';
import { normalizeBrPhoneForWa } from '../whatsapp/whatsappProvider';
import type { QuoteRecord } from './types';

function brDate(iso: string): string {
  const p = iso.split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
}

export function buildQuoteWhatsAppUrl(phone: string, message: string): string {
  const clean = normalizeBrPhoneForWa(phone);
  const encoded = encodeURIComponent(message);
  return clean ? `https://wa.me/${clean}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export interface QuoteShareTextParams {
  quote: QuoteRecord;
  companyDisplayName: string;
  rules: Pick<
    RentalRules,
    'cancelamentoFaixa30DiasPercent' | 'cancelamentoFaixa15DiasPercent' | 'cancelamentoFaixa7DiasPercent'
  >;
  printHeader?: string;
  printFooter?: string;
  pix?: { ok: true; merchantName: string; merchantCity: string; payload: string } | { ok: false; error?: string };
}

export function buildQuoteShareText({
  quote,
  companyDisplayName,
  rules,
  printHeader,
  printFooter,
  pix,
}: QuoteShareTextParams): string {
  const sinalCents = Math.round((quote.totalCents * quote.sinalPercent) / 100);
  const headerText = printHeader?.trim() ?? '';
  const footerText = printFooter?.trim() ?? '';
  const observacoesText = quote.observacoes?.trim() ?? '';

  const sections: string[] = [];

  const introLines = [
    `Olá, ${quote.clienteNome}! Segue a sua proposta *${quote.numero} (v${quote.versao})* da *${companyDisplayName}*:`,
  ];
  if (headerText) {
    introLines.push(headerText);
  }
  sections.push(introLines.join('\n'));

  sections.push(
    [
      '*Dados do evento*',
      `• Evento: ${quote.eventoTipo} · ${quote.convidados} convidados`,
      `• Local: ${quote.localEvento}`,
      `• Retirada / Entrega: ${brDate(quote.dataRetirada)}`,
      `• Data do Evento: ${brDate(quote.dataEvento)}`,
      `• Devolução prevista: ${brDate(quote.dataDevolucaoPrevista)}`,
      `• Válida até: ${brDate(quote.validadeAte)}`,
    ].join('\n')
  );

  if (quote.itens.length > 0) {
    const itemLines = quote.itens.map((item) => {
      const base = `• ${item.quantidade}x ${item.nome} (${item.codigo})`;
      if (!quote.mostrarValorUnitario) return base;
      const lineTotal = item.valorUnitarioCents * item.quantidade;
      return `${base} — ${formatBRL(item.valorUnitarioCents)} un. = ${formatBRL(lineTotal)}`;
    });
    sections.push(['*Itens da proposta*', ...itemLines].join('\n'));
  }

  const totalsLines = ['*Resumo de valores*'];
  if (quote.freteCents > 0 || quote.descontoCents > 0) {
    totalsLines.push(`• Subtotal dos itens: ${formatBRL(quote.subtotalCents)}`);
  }
  if (quote.freteCents > 0) {
    totalsLines.push(`• Frete / Entrega: ${formatBRL(quote.freteCents)}`);
  }
  if (quote.descontoCents > 0) {
    totalsLines.push(`• Desconto: -${formatBRL(quote.descontoCents)}`);
  }
  totalsLines.push(`• Valor único da locação (sem diária): *${formatBRL(quote.totalCents)}*`);
  totalsLines.push(`• Sinal (${quote.sinalPercent}%): *${formatBRL(sinalCents)}*`);
  sections.push(totalsLines.join('\n'));

  if (quote.opcoesProposta.length > 0) {
    const optionLines = quote.opcoesProposta.map(
      (op) => `• *${op.nome}:* ${formatBRL(op.valorTotalCents)} — ${op.descricao}`
    );
    sections.push(['*Opções de proposta*', ...optionLines].join('\n'));
  }

  const conditionLines = [
    '*Condições e cancelamento*',
    '• Valor único pela locação (NÃO é diária).',
    `• Sinal de ${quote.sinalPercent}% (${formatBRL(sinalCents)}) para reservar as datas.`,
    `• Cancelamento: ${rules.cancelamentoFaixa30DiasPercent}% (30d+) · ${rules.cancelamentoFaixa15DiasPercent}% (15d) · ${rules.cancelamentoFaixa7DiasPercent}% (<7d).`,
  ];
  if (observacoesText) {
    conditionLines.push(`• Observações: ${observacoesText}`);
  }
  sections.push(conditionLines.join('\n'));

  if (pix?.ok) {
    sections.push(
      [
        `*Pix copia e cola do sinal (${formatBRL(sinalCents)})*`,
        `Recebedor: ${pix.merchantName} · ${pix.merchantCity}`,
        pix.payload,
      ].join('\n')
    );
  }

  sections.push('Para aprovar, responda este WhatsApp!');

  if (footerText) {
    sections.push(footerText);
  }

  return sections.join('\n\n');
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback para ambientes onde a API de Clipboard é bloqueada (iframe/HTTP/Electron)
    }
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}

export const QuotePdfPreviewModal: React.FC<{
  quote: QuoteRecord | null;
  onClose: () => void;
  onToggleUnit: (id: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ quote, onClose, onToggleUnit, onNotify }) => {
  const company = useAccessStore((s) => s.company);
  const rules = useAccessStore((s) => s.rentalRules);
  const printHeader = useAccessStore((s) => s.printHeader);
  const printFooter = useAccessStore((s) => s.printFooter);
  const customers = useCustomersStore((s) => s.customers);
  const [ecoPrint, setEcoPrint] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const customerPhone = useMemo(() => {
    if (!quote) return '';
    const byId = customers.find((c) => c.id === quote.clienteId);
    if (byId?.telefone?.trim()) return byId.telefone;
    const targetName = quote.clienteNome.trim().toLowerCase();
    const byName = customers.find(
      (c) => !c.anonimizado && c.nome.trim().toLowerCase() === targetName
    );
    return byName?.telefone ?? '';
  }, [quote, customers]);

  if (!quote) return null;

  const companyDisplayName = resolveCompanyDisplayName(company.nomeFantasia);
  const companyLogoUrl = getSafeCompanyLogoUrl(company.logoDataUrl);
  const sinalCents = Math.round((quote.totalCents * quote.sinalPercent) / 100);
  const pixResult = buildPixBrCodeResult({
    chavePix: company.chavePix,
    valorCents: sinalCents,
    ref: quote.numero,
    merchantName: company.nomeFantasia?.trim() || company.razaoSocial?.trim() || companyDisplayName,
    merchantCity: company.cidade,
    merchantAddressFallback: company.endereco,
  });

  const shareText = buildQuoteShareText({
    quote,
    companyDisplayName,
    rules,
    printHeader,
    printFooter,
    pix: pixResult,
  });

  const whatsAppUrl = buildQuoteWhatsAppUrl(customerPhone, shareText);

  const copyWhatsApp = async () => {
    const ok = await copyTextToClipboard(shareText);
    if (ok) {
      setCopied(true);
      onNotify(`Proposta ${quote.numero} completa copiada para enviar ao cliente!`, 'success');
    } else {
      onNotify('Não foi possível copiar automaticamente. Permita o acesso à área de transferência.', 'warning');
    }
  };

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const result = await exportCurrentViewAsPdf(
        `Orcamento_${quote.numero}_${quote.clienteNome}`,
        'a4-portrait'
      );
      const feedback = formatPdfExportFeedback(result);
      if (feedback) {
        onNotify(feedback.message, feedback.tone);
      }
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071342]/60 p-3 sm:p-4 ld-print-overlay">
      <div className="w-full max-w-[56rem] h-[92vh] sm:h-[90vh] bg-[#F1F5FC] rounded-2xl border border-[#DCE3F2] shadow-2xl overflow-hidden flex flex-col ld-print-shell">
        <div className="px-4 sm:px-5 py-3 bg-white border-b border-[#DCE3F2] shrink-0 ld-no-print space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[0.98rem] font-bold text-[#0E1A3B]">
                Proposta {quote.numero} · v{quote.versao}
              </h2>
              <p className="text-[0.72rem] text-[#526082] truncate">
                {quote.clienteNome} · {quote.eventoTipo}
              </p>
            </div>
            <button
              type="button"
              aria-label="Fechar prévia do orçamento"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#526082] hover:text-[#0E1A3B] hover:bg-[#F1F5FC] cursor-pointer shrink-0"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-[0.72rem] text-[#2E3D66] cursor-pointer">
                <input
                  type="checkbox"
                  checked={quote.mostrarValorUnitario}
                  onChange={() => onToggleUnit(quote.id)}
                  className="accent-[#163BB8]"
                />
                Valor por item
              </label>
              <label className="inline-flex items-center gap-1.5 text-[0.72rem] text-[#2E3D66] cursor-pointer">
                <input
                  type="checkbox"
                  checked={ecoPrint}
                  onChange={(e) => setEcoPrint(e.target.checked)}
                  className="accent-[#163BB8]"
                />
                Impressão econômica
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <UiButton size="sm" variant="secondary" onClick={() => void copyWhatsApp()}>
                {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copiado!' : 'Copiar'}
              </UiButton>
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-3 rounded-xl border border-[#86EFAC] bg-[#E7F8EE] text-[#15803D] hover:bg-[#DCFCE7] text-[0.76rem] font-bold inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <UiButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  window.location.href = `mailto:?subject=${encodeURIComponent(`Orçamento ${quote.numero}`)}&body=${encodeURIComponent(shareText)}`;
                }}
              >
                <Mail className="w-3.5 h-3.5" />
                E-mail
              </UiButton>
              <UiButton
                size="sm"
                variant="outline"
                onClick={() =>
                  printCurrentViewWithTitle(
                    `Orcamento_${quote.numero}_${quote.clienteNome}`,
                    'a4-portrait'
                  )
                }
              >
                <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
                Imprimir
              </UiButton>
              <UiButton
                size="sm"
                variant="gold"
                disabled={exportingPdf}
                onClick={() => void handleDownloadPdf()}
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
              </UiButton>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-5 ld-print-document">
          <article className="bg-white rounded-xl border border-[#DCE3F2] shadow-sm p-5 sm:p-8 space-y-5 text-[0.8rem] text-[#0E1A3B] ld-print-page ld-print-expand">
            <div
              className={`rounded-xl p-5 flex flex-col sm:flex-row print:flex-row ld-print-flex-row sm:items-center print:items-center justify-between gap-3 ld-print-keep ${
                ecoPrint
                  ? 'bg-white text-[#0E1A3B] border-2 border-[#0E1A3B]'
                  : 'text-white'
              }`}
              style={
                ecoPrint
                  ? undefined
                  : { background: 'linear-gradient(120deg, #071342 0%, #2B1760 100%)' }
              }
            >
              <div className="flex items-center gap-3.5">
                {companyLogoUrl && (
                  <img
                    src={companyLogoUrl}
                    alt={companyDisplayName}
                    className={`h-12 max-w-[140px] object-contain rounded-lg p-1 shrink-0 ${
                      ecoPrint ? 'bg-white border border-[#DCE3F2]' : 'bg-white/95'
                    }`}
                  />
                )}
                <div>
                  {!companyLogoUrl && (
                    <p className="font-serif text-[1.6rem] font-bold leading-none">
                      {companyDisplayName}
                    </p>
                  )}
                  <p className={`text-[0.76rem] mt-1 ${ecoPrint ? 'text-[#526082]' : 'text-white/80'}`}>
                    {companyLogoUrl ? `${companyDisplayName} · ` : ''}Proposta {quote.numero} · {quote.eventoTipo} · {quote.convidados} convidados
                  </p>
                  {printHeader.trim() && (
                    <p
                      className={`text-[0.68rem] mt-0.5 whitespace-pre-line ${
                        ecoPrint ? 'text-[#163BB8] font-semibold' : 'text-[#F3DC9F]'
                      }`}
                    >
                      {printHeader}
                    </p>
                  )}
                </div>
              </div>
              <div className="sm:text-right print:text-right ld-print-text-right text-[0.75rem] shrink-0">
                <p className={`font-bold ${ecoPrint ? 'text-[#0E1A3B]' : 'text-[#F3DC9F]'}`}>
                  Válida até {brDate(quote.validadeAte)}
                </p>
                <p className={ecoPrint ? 'text-[#526082]' : 'text-white/80'}>
                  Local: {quote.localEvento}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 ld-print-grid-3 gap-3 text-center ld-print-keep">
              <div
                className={`rounded-xl border p-3 ${
                  ecoPrint ? 'bg-white border-[#94A3B8]' : 'bg-[#F5F8FE] border-[#DCE3F2]'
                }`}
              >
                <p className="text-[0.66rem] uppercase font-bold text-[#526082]">Retirada / Entrega</p>
                <p className="font-bold text-[0.9rem]">{brDate(quote.dataRetirada)}</p>
              </div>
              <div
                className={`rounded-xl border p-3 ${
                  ecoPrint ? 'bg-white border-2 border-[#0E1A3B]' : 'bg-[#E8EEFC] border-[#CED8EC]'
                }`}
              >
                <p className={`text-[0.66rem] uppercase font-bold ${ecoPrint ? 'text-[#0E1A3B]' : 'text-[#163BB8]'}`}>
                  Data do Evento
                </p>
                <p className={`font-bold text-[0.9rem] ${ecoPrint ? 'text-[#0E1A3B]' : 'text-[#163BB8]'}`}>
                  {brDate(quote.dataEvento)}
                </p>
              </div>
              <div
                className={`rounded-xl border p-3 ${
                  ecoPrint ? 'bg-white border-[#94A3B8]' : 'bg-[#F5F8FE] border-[#DCE3F2]'
                }`}
              >
                <p className="text-[0.66rem] uppercase font-bold text-[#526082]">Devolução prevista</p>
                <p className="font-bold text-[0.9rem]">{brDate(quote.dataDevolucaoPrevista)}</p>
              </div>
            </div>

            <div className="rounded-lg border border-[#DCE3F2] overflow-x-auto ld-print-expand">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className={`text-[0.7rem] font-bold uppercase text-[#526082] border-b border-[#DCE3F2] ${
                      ecoPrint ? 'bg-white border-b-2 border-[#0E1A3B]' : 'bg-[#F5F8FE]'
                    }`}
                  >
                    <th className="py-2 px-3">Item</th>
                    <th className="py-2 px-3 text-center ld-print-nowrap">Qtd.</th>
                    {quote.mostrarValorUnitario && <th className="py-2 px-3 text-right ld-print-nowrap">Unit.</th>}
                    {quote.mostrarValorUnitario && <th className="py-2 px-3 text-right ld-print-nowrap">Subtotal</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5FC]">
                  {quote.itens.map((i) => (
                    <tr key={i.id} className="ld-print-keep">
                      <td className="py-2 px-3 font-semibold">
                        {i.nome} <span className="text-[0.68rem] text-[#7C88A8] ld-print-nowrap">({i.codigo})</span>
                      </td>
                      <td className="py-2 px-3 text-center ld-tabular ld-print-nowrap">{i.quantidade}</td>
                      {quote.mostrarValorUnitario && (
                        <td className="py-2 px-3 text-right ld-tabular ld-print-nowrap">{formatBRL(i.valorUnitarioCents)}</td>
                      )}
                      {quote.mostrarValorUnitario && (
                        <td className="py-2 px-3 text-right ld-tabular ld-print-nowrap font-semibold">
                          {formatBRL(i.valorUnitarioCents * i.quantidade)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 ld-print-grid-3 gap-3 ld-print-keep">
              {quote.opcoesProposta.map((op) => (
                <div
                  key={op.nome}
                  className={`rounded-xl border p-3 ${
                    ecoPrint
                      ? op.nome === 'Completo'
                        ? 'border-2 border-[#0E1A3B] bg-white'
                        : 'border-[#94A3B8] bg-white'
                      : op.nome === 'Completo'
                      ? 'border-[#163BB8] bg-[#E8EEFC]/50'
                      : 'border-[#DCE3F2] bg-[#F5F8FE]'
                  }`}
                >
                  <p className="font-bold text-[#0E1A3B]">{op.nome}</p>
                  <p className="text-[0.68rem] text-[#526082] mt-0.5">{op.descricao}</p>
                  <p className={`text-[1.05rem] font-extrabold mt-2 ld-tabular ${ecoPrint ? 'text-[#0E1A3B]' : 'text-[#163BB8]'}`}>
                    {formatBRL(op.valorTotalCents)}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 ld-print-grid-2 gap-4 pt-3 border-t border-[#DCE3F2] ld-print-keep">
              <div className="text-[0.72rem] text-[#2E3D66] space-y-1">
                <p className="font-bold text-[#0E1A3B]">Condições e cancelamento</p>
                <p>• Valor único pela locação (NÃO é diária).</p>
                <p>• Sinal de {quote.sinalPercent}% ({formatBRL(sinalCents)}) para reservar as datas.</p>
                <p>• Cancelamento: {rules.cancelamentoFaixa30DiasPercent}% (30d+) · {rules.cancelamentoFaixa15DiasPercent}% (15d) · {rules.cancelamentoFaixa7DiasPercent}% (&lt;7d).</p>
                <p className={`font-bold pt-1 ${ecoPrint ? 'text-[#0E1A3B]' : 'text-[#163BB8]'}`}>
                  Para aprovar, responda este WhatsApp!
                </p>
              </div>
              <div
                className={`rounded-xl border p-3 text-[0.68rem] ${
                  ecoPrint ? 'bg-white border-[#94A3B8]' : 'bg-[#F5F8FE] border-[#DCE3F2]'
                }`}
              >
                <p className="font-bold text-[#0E1A3B] mb-1">Pix copia e cola do sinal ({formatBRL(sinalCents)})</p>
                {pixResult.ok ? (
                  <>
                    <p className="text-[0.64rem] text-[#526082] mb-1">
                      Recebedor: {pixResult.merchantName} · {pixResult.merchantCity}
                    </p>
                    <p className="font-mono break-all text-[#2E3D66]">{pixResult.payload}</p>
                  </>
                ) : (
                  <p className="text-[#92400E]">{pixResult.error}</p>
                )}
              </div>
            </div>

            {printFooter.trim() && (
              <footer className="pt-2 border-t border-[#DCE3F2] text-center text-[0.68rem] text-[#526082] whitespace-pre-line">
                {printFooter}
              </footer>
            )}
          </article>
        </div>
      </div>
    </div>
  );
};
