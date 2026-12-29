import { formatBRL } from '../../shared/utils/money';
import { normalizeBrPhoneForWa } from '../whatsapp/whatsappProvider';
import type { PdvPaymentMethod, PdvSale } from './types';

const METHOD_LABELS: Record<PdvPaymentMethod, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  debito: 'Cartão Débito',
  credito: 'Cartão Crédito',
  transferencia: 'Transferência',
  vale_cliente: 'Crédito / Vale',
  crediario: 'Crediário',
};

export function buildPdvReceiptWhatsAppText(
  sale: PdvSale,
  companyName: string,
  printFooter?: string
): string {
  const lines: string[] = [
    `*${companyName}*`,
    `Comprovante não fiscal · *${sale.numero}*`,
    `Data: ${sale.dataHora}`,
    `Cliente: ${sale.clienteNome}`,
    '',
    '*Itens:*',
  ];

  for (const item of sale.itens) {
    const lineNet = Math.max(0, item.valorUnitarioCents * item.quantidade - Math.max(0, item.descontoCents));
    const itemDescNote =
      item.descontoCents > 0 ? ` (desc. -${formatBRL(item.descontoCents)})` : '';
    lines.push(
      `• ${item.quantidade}x ${item.nome} — ${formatBRL(lineNet)}${itemDescNote}`
    );
  }

  lines.push('');
  if (sale.descontoGeralCents > 0) {
    lines.push(`Subtotal: ${formatBRL(sale.subtotalCents)}`);
    lines.push(`Desconto geral: -${formatBRL(sale.descontoGeralCents)}`);
  }
  lines.push(`*TOTAL: ${formatBRL(sale.totalCents)}*`);

  if (sale.pagamentos.length > 0) {
    lines.push('');
    lines.push('*Pagamento:*');
    for (const pg of sale.pagamentos) {
      const label = METHOD_LABELS[pg.metodo] ?? pg.metodo;
      const installments = pg.parcelas && pg.parcelas > 1 ? ` (${pg.parcelas}x)` : '';
      const change =
        pg.trocoCents && pg.trocoCents > 0 ? ` · Troco ${formatBRL(pg.trocoCents)}` : '';
      lines.push(`• ${label}${installments}: ${formatBRL(pg.valorCents)}${change}`);
    }
  }

  lines.push('');
  lines.push('_SEM VALOR FISCAL — Documento de conferência_');
  const footer = printFooter?.trim();
  if (footer) {
    lines.push(footer);
  }

  return lines.join('\n');
}

export function buildPdvReceiptWhatsAppUrl(phone: string | undefined, text: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  const waPhone = digits.length >= 10 ? normalizeBrPhoneForWa(digits) : '';
  const encoded = encodeURIComponent(text);
  return waPhone
    ? `https://wa.me/${waPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
