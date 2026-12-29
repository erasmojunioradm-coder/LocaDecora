import React, { useMemo, useState } from 'react';
import { Copy, Mail, MessageCircle, Printer, X } from 'lucide-react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { UiButton } from '../../shared/ui';
import { formatBRL } from '../../shared/utils/money';
import { buildPixBrCodeResult } from '../../shared/utils/pix';
import { printCurrentViewWithTitle } from '../../shared/utils/printDocument';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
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

  const shareText = [
    `Olá, ${quote.clienteNome}! Segue a sua proposta *${quote.numero}* da *${companyDisplayName}*:`,
    `• Evento: ${quote.eventoTipo} (${brDate(quote.dataEvento)})`,
    `• Retirada: ${brDate(quote.dataRetirada)} · Devolução: ${brDate(quote.dataDevolucaoPrevista)}`,
    `• Valor único da locação (sem diária): *${formatBRL(quote.totalCents)}*`,
    `• Sinal (${quote.sinalPercent}%): ${formatBRL(sinalCents)} · Válido até ${brDate(quote.validadeAte)}`,
    'Para aprovar, responda este WhatsApp!',
  ].join('\n');

  const whatsAppUrl = buildQuoteWhatsAppUrl(customerPhone, shareText);

  const copyWhatsApp = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
      onNotify(`Proposta ${quote.numero} copiada!`, 'success');
    } catch {
      onNotify('Texto pronto! Permita a área de transferência.', 'warning');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071342]/60 p-3 sm:p-4 ld-print-overlay">
      <div className="w-full max-w-[56rem] h-[92vh] sm:h-[90vh] bg-[#F1F5FC] rounded-2xl border border-[#DCE3F2] shadow-2xl overflow-hidden flex flex-col ld-print-shell">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-3 bg-white border-b border-[#DCE3F2] shrink-0 ld-no-print">
          <div className="min-w-0">
            <h2 className="text-[0.98rem] font-bold text-[#0E1A3B]">
              Proposta {quote.numero} · v{quote.versao}
            </h2>
            <p className="text-[0.72rem] text-[#526082] truncate">
              {quote.clienteNome} · {quote.eventoTipo}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
            <UiButton size="sm" variant="secondary" onClick={() => void copyWhatsApp()}>
              <Copy className="w-3.5 h-3.5" />
              Copiar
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
              variant="gold"
              onClick={() =>
                printCurrentViewWithTitle(
                  `Orcamento_${quote.numero}_${quote.clienteNome}`,
                  'a4-portrait'
                )
              }
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / PDF
            </UiButton>
            <button
              type="button"
              aria-label="Fechar prévia do orçamento"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#526082] hover:bg-[#F1F5FC] cursor-pointer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-5 ld-print-document">
          <article className="bg-white rounded-xl border border-[#DCE3F2] shadow-sm p-5 sm:p-8 space-y-5 text-[0.8rem] text-[#0E1A3B] ld-print-page ld-print-expand">
            <div
              className={`rounded-xl p-5 flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-3 ld-print-keep ${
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
              <div className="sm:text-right print:text-right text-[0.75rem]">
                <p className={`font-bold ${ecoPrint ? 'text-[#0E1A3B]' : 'text-[#F3DC9F]'}`}>
                  Válida até {brDate(quote.validadeAte)}
                </p>
                <p className={ecoPrint ? 'text-[#526082]' : 'text-white/80'}>
                  Local: {quote.localEvento}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3 text-center ld-print-keep">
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
                    <th className="py-2 px-3 text-center">Qtd.</th>
                    {quote.mostrarValorUnitario && <th className="py-2 px-3 text-right">Unit.</th>}
                    {quote.mostrarValorUnitario && <th className="py-2 px-3 text-right">Subtotal</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5FC]">
                  {quote.itens.map((i) => (
                    <tr key={i.id} className="ld-print-keep">
                      <td className="py-2 px-3 font-semibold">
                        {i.nome} <span className="text-[0.68rem] text-[#7C88A8]">({i.codigo})</span>
                      </td>
                      <td className="py-2 px-3 text-center ld-tabular">{i.quantidade}</td>
                      {quote.mostrarValorUnitario && (
                        <td className="py-2 px-3 text-right ld-tabular">{formatBRL(i.valorUnitarioCents)}</td>
                      )}
                      {quote.mostrarValorUnitario && (
                        <td className="py-2 px-3 text-right ld-tabular font-semibold">
                          {formatBRL(i.valorUnitarioCents * i.quantidade)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3 ld-print-keep">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4 pt-3 border-t border-[#DCE3F2] ld-print-keep">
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
