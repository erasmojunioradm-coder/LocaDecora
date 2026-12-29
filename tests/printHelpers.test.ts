import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_COMPANY_INFO, DEFAULT_RENTAL_RULES } from '../src/modules/acesso/defaults';
import { buildClientEventPortalHtml } from '../src/modules/checklists/checklistEngine';
import { buildPurchaseOrderHtml } from '../src/modules/compras/purchaseEngine';
import { buildLoyaltyReportHtml } from '../src/modules/fidelizacao/loyaltyEngine';
import { DEFAULT_RENTALS } from '../src/modules/locacao/defaults';
import { RentalOperationsModal } from '../src/modules/locacao/RentalOperationsModal';
import {
  RentalPaymentReceiptModal,
  buildRentalReceiptWhatsAppText,
  buildRentalReceiptWhatsAppUrl,
} from '../src/modules/locacao/RentalPaymentReceiptModal';
import { buildManifestHtml } from '../src/modules/logistica/logisticsEngine';
import {
  buildQuoteShareText,
  buildQuoteWhatsAppUrl,
} from '../src/modules/orcamentos/QuotePdfPreviewModal';
import { DEFAULT_QUOTES } from '../src/modules/orcamentos/quotesStore';

describe('Padronização de Impressos, Termo de Devolução, Recibo e Orçamento', () => {
  it('gera texto e URL de WhatsApp do recibo de locação e do orçamento com DDI 55', () => {
    const rental = DEFAULT_RENTALS[0];
    const text = buildRentalReceiptWhatsAppText(rental, 'Festa Bela', 'Obrigado pela preferência!');
    expect(text).toContain('RECIBO DE PAGAMENTO — Festa Bela');
    expect(text).toContain(rental.numero);
    expect(text).toContain(rental.clienteNome);
    expect(text).toContain('Obrigado pela preferência!');

    const receiptUrl = buildRentalReceiptWhatsAppUrl('(11) 98765-4321', text);
    expect(receiptUrl.startsWith('https://wa.me/5511987654321?text=')).toBe(true);

    const quoteUrl = buildQuoteWhatsAppUrl('(21) 99999-8888', 'Olá orçamento!');
    expect(quoteUrl.startsWith('https://wa.me/5521999998888?text=')).toBe(true);
    expect(buildQuoteWhatsAppUrl('', 'Sem telefone')).toBe('https://wa.me/?text=Sem%20telefone');
  });

  it('copia todas as informações de impressão da proposta em buildQuoteShareText', () => {
    const quote = {
      ...DEFAULT_QUOTES[0],
      mostrarValorUnitario: true,
      freteCents: 15000,
      observacoes: 'Montagem na sexta-feira.',
    };
    const fullText = buildQuoteShareText({
      quote,
      companyDisplayName: 'Sua empresa',
      rules: DEFAULT_RENTAL_RULES,
      printHeader: 'Excelência para o seu evento',
      printFooter: 'Rua das Flores, 100 · WhatsApp (11) 99999-0000',
      pix: {
        ok: true,
        merchantName: 'SUA EMPRESA',
        merchantCity: 'SAO PAULO',
        payload: '00020126330014br.gov.bcb.pix',
      },
    });

    expect(fullText).toContain(`${quote.numero} (v${quote.versao})`);
    expect(fullText).toContain('Excelência para o seu evento');
    expect(fullText).toContain('Rua das Flores, 100 · WhatsApp (11) 99999-0000');
    expect(fullText).toContain(quote.localEvento);
    expect(fullText).toContain(`${quote.convidados} convidados`);
    for (const item of quote.itens) {
      expect(fullText).toContain(`${item.quantidade}x ${item.nome} (${item.codigo})`);
      expect(fullText).toContain('un. =');
    }
    expect(fullText).toContain('Frete / Entrega:');
    for (const op of quote.opcoesProposta) {
      expect(fullText).toContain(`*${op.nome}:*`);
      expect(fullText).toContain(op.descricao);
    }
    expect(fullText).toContain('Condições e cancelamento');
    expect(fullText).toContain('Montagem na sexta-feira.');
    expect(fullText).toContain('00020126330014br.gov.bcb.pix');

    const withoutUnit = buildQuoteShareText({
      quote: { ...quote, mostrarValorUnitario: false },
      companyDisplayName: 'Sua empresa',
      rules: DEFAULT_RENTAL_RULES,
    });
    expect(withoutUnit).not.toContain('un. =');
    expect(withoutUnit).toContain(quote.itens[0].nome);
  });

  it('renderiza RentalPaymentReceiptModal com recibo de locação e Termo de Devolução no RentalOperationsModal', () => {
    const rental = DEFAULT_RENTALS[0];
    const receiptHtml = renderToStaticMarkup(
      React.createElement(RentalPaymentReceiptModal, {
        open: true,
        rental,
        onClose: () => {},
      })
    );
    expect(receiptHtml).toContain('Recibo de Pagamento de Locação');
    expect(receiptHtml).toContain(rental.numero);
    expect(receiptHtml).toContain('Lucas &amp; Camila Ferreira');
    expect(receiptHtml).toContain('Térmica 80mm');
    expect(receiptHtml).toContain('Folha A4');

    const returnHtml = renderToStaticMarkup(
      React.createElement(RentalOperationsModal, {
        mode: 'devolucao',
        rental: { ...rental, status: 'na_rua' },
        onClose: () => {},
        onCheckout: () => true,
        onReturn: () => {},
      })
    );
    expect(returnHtml).toContain('TERMO DE DEVOLUÇÃO, VISTORIA E APURAÇÃO DE AVARIAS');
    expect(returnHtml).toContain('Conferido / Recebido no depósito por');
    expect(returnHtml).toContain('Imprimir termo');
  });

  it('propaga printHeader e printFooter escapados nos geradores HTML de checklists, logística, compras e fidelização', () => {
    const company = {
      ...DEFAULT_COMPANY_INFO,
      nomeFantasia: 'Casa & Festa',
      logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    };
    const header = 'Filial Centro · Plantão 24h';
    const footer = 'Documento oficial <conferência>';

    const portalHtml = buildClientEventPortalHtml({
      rental: DEFAULT_RENTALS[0],
      company,
      rules: DEFAULT_RENTAL_RULES,
      clientItems: [],
      options: {
        incluirValores: true,
        incluirReposicao: false,
        incluirPix: false,
        incluirRegras: false,
        incluirChecklistCliente: false,
      },
      printHeader: header,
      printFooter: footer,
    });
    expect(portalHtml).toContain(header);
    expect(portalHtml).toContain('Documento oficial &lt;conferência&gt;');

    const manifestHtml = buildManifestHtml({
      company,
      date: '2026-12-20',
      motorista: 'Marcos',
      stops: [],
      consolidated: [],
      observacoes: '',
      printHeader: header,
      printFooter: footer,
    });
    expect(manifestHtml).toContain('class="brand-logo"');
    expect(manifestHtml).toContain(header);
    expect(manifestHtml).toContain('Documento oficial &lt;conferência&gt;');

    const purchaseHtml = buildPurchaseOrderHtml({
      order: {
        id: 'po-test',
        numero: 'CMP-2026-0001',
        supplierId: 's1',
        supplierNome: 'Fornecedor X',
        supplierTelefone: '',
        dataEmissao: '2026-12-20',
        previsaoEntrega: '2026-12-24',
        status: 'enviado',
        freteCents: 0,
        descontoCents: 0,
        totalCents: 5000,
        observacoes: '',
        itens: [],
      },
      company,
      printHeader: header,
      printFooter: footer,
    });
    expect(purchaseHtml).toContain('class="brand-logo"');
    expect(purchaseHtml).toContain(header);
    expect(purchaseHtml).toContain('Documento oficial &lt;conferência&gt;');

    const loyaltyHtml = buildLoyaltyReportHtml({
      company,
      nps: {
        totalSent: 1,
        totalAnswered: 1,
        promoters: 1,
        passives: 0,
        detractors: 0,
        npsScore: 100,
        averageRating: 10,
      },
      balances: [],
      todayIso: '2026-12-20',
      printHeader: header,
      printFooter: footer,
    });
    expect(loyaltyHtml).toContain('class="brand-logo"');
    expect(loyaltyHtml).toContain(header);
    expect(loyaltyHtml).toContain('Documento oficial &lt;conferência&gt;');
  });
});
