import { describe, expect, it } from 'vitest';
import {
  buildPdvReceiptWhatsAppText,
  buildPdvReceiptWhatsAppUrl,
} from '../src/modules/pdv/pdvReceiptWhatsApp';
import type { PdvSale } from '../src/modules/pdv/types';

describe('PDV · Envio de cupom por WhatsApp', () => {
  const sale: PdvSale = {
    id: 'sale-1',
    numero: 'PDV-2026-0042',
    dataHora: '28/12 20:15',
    operador: 'Operador',
    vendedor: 'Operador',
    clienteNome: 'Maria Silva',
    itens: [
      {
        productId: 'p-1',
        codigo: 'CAD-001',
        nome: 'Cadeira Tiffany',
        quantidade: 2,
        valorUnitarioCents: 2500,
        descontoCents: 200,
      },
    ],
    subtotalCents: 4800,
    descontoGeralCents: 500,
    totalCents: 4300,
    pagamentos: [{ metodo: 'dinheiro', valorCents: 5000, trocoCents: 700 }],
    status: 'concluida',
  };

  it('formata mensagem com itens, desconto, total, troco e aviso não fiscal', () => {
    const text = buildPdvReceiptWhatsAppText(sale, 'LocaDecora', 'Obrigado pela preferência!');
    expect(text).toContain('*LocaDecora*');
    expect(text).toContain('PDV-2026-0042');
    expect(text).toContain('2x Cadeira Tiffany');
    expect(text).toContain('(desc. -R$');
    expect(text).toContain('Desconto geral: -R$');
    expect(text).toContain('*TOTAL: R$');
    expect(text).toContain('Troco R$');
    expect(text).toContain('SEM VALOR FISCAL');
    expect(text).toContain('Obrigado pela preferência!');
  });

  it('monta URL oficial wa.me com telefone normalizado ou seletor de contato quando vazio', () => {
    const withPhone = buildPdvReceiptWhatsAppUrl('(11) 98765-4321', 'Olá mundo');
    expect(withPhone).toBe('https://wa.me/5511987654321?text=Ol%C3%A1%20mundo');

    const withoutPhone = buildPdvReceiptWhatsAppUrl('', 'Olá');
    expect(withoutPhone).toBe('https://wa.me/?text=Ol%C3%A1');
  });
});
