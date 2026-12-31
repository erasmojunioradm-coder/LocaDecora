import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ExportPdfPayloadSchema } from '../electron/ipcSchemas';
import { DEFAULT_COMPANY_INFO, DEFAULT_RENTAL_RULES } from '../src/modules/acesso/defaults';
import { buildClientEventPortalHtml } from '../src/modules/checklists/checklistEngine';
import { buildPurchaseOrderHtml } from '../src/modules/compras/purchaseEngine';
import { ContractA4Pages } from '../src/modules/contratos/ContractA4Pages';
import { buildContractContentFromRental } from '../src/modules/contratos/contractGenerator';
import { CONTRACT_LEGAL_WARNING, DEFAULT_CONTRACT_TEMPLATES } from '../src/modules/contratos/defaults';
import type { RentalContractDocument } from '../src/modules/contratos/types';
import { buildLoyaltyReportHtml } from '../src/modules/fidelizacao/loyaltyEngine';
import { buildAccountantSummaryHtml } from '../src/modules/financeiro/accountantPackageEngine';
import { buildExecutiveFinanceHtml } from '../src/modules/financeiro/financeAdvancedEngine';
import { DEFAULT_RENTALS } from '../src/modules/locacao/defaults';
import { RentalOperationsModal } from '../src/modules/locacao/RentalOperationsModal';
import {
  RentalPaymentReceiptModal,
  buildRentalReceiptWhatsAppText,
  buildRentalReceiptWhatsAppUrl,
} from '../src/modules/locacao/RentalPaymentReceiptModal';
import { buildManifestHtml } from '../src/modules/logistica/logisticsEngine';
import {
  QuotePdfPreviewModal,
  buildQuoteShareText,
  buildQuoteWhatsAppUrl,
} from '../src/modules/orcamentos/QuotePdfPreviewModal';
import { DEFAULT_QUOTES } from '../src/modules/orcamentos/quotesStore';
import { buildSalonPrintableHtml } from '../src/modules/salao2d/salonEngine';
import {
  exportCurrentViewAsPdf,
  exportHtmlDocumentAsPdf,
  formatPdfExportFeedback,
} from '../src/shared/utils/printDocument';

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
    expect(receiptHtml).toContain('Baixar PDF');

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
    expect(loyaltyHtml).toContain('print-color-adjust:exact');
    expect(portalHtml).toContain('print-color-adjust:exact');
    expect(manifestHtml).toContain('print-color-adjust:exact');
    expect(purchaseHtml).toContain('print-color-adjust:exact');

    const financeHtml = buildExecutiveFinanceHtml({
      company,
      monthPrefix: '2026-12',
      goal: {
        monthPrefix: '2026-12',
        metaCents: 1000000,
        realizadoCents: 750000,
        previstoAbertoCents: 300000,
        projecaoTotalCents: 1050000,
        faltaCents: 250000,
        atingimentoPercent: 75,
        projecaoPercent: 105,
        diasRestantes: 5,
        ritmoDiarioNecessarioCents: 50000,
        status: 'no_ritmo',
      },
      aging: {
        totalOpenCents: 1000000,
        totalOverdueCents: 50000,
        overdueCount: 1,
        dueTodayCents: 0,
        dueTodayCount: 0,
        delinquencyRatePercent: 5,
        buckets: [],
      },
      horizons: [],
      printHeader: header,
      printFooter: footer,
    });
    expect(financeHtml).toContain('class="head-logo"');
    expect(financeHtml).toContain(header);
    expect(financeHtml).toContain('Documento oficial &lt;conferência&gt;');
    expect(financeHtml).toContain('print-color-adjust:exact');
    expect(financeHtml).toContain('@page { size:A4 portrait;');

    const salonHtml = buildSalonPrintableHtml(
      {
        id: 'sal-1',
        nome: 'Salão Nobre',
        localNome: 'Espaço Jardim',
        eventoTipo: 'Casamento',
        widthM: 12,
        lengthM: 16,
        gridStepM: 0.25,
        targetGuests: 120,
        observacoes: '',
        elements: [],
        atualizadoEm: '2026-12-20T10:00:00.000Z',
      },
      {
        areaM2: 192,
        totalSeats: 0,
        seatCoveragePercent: 0,
        elementCount: 0,
        occupiedAreaM2: 0,
        circulationPercent: 100,
        collisions: [],
        stockChecks: [],
        hasStockAlert: false,
      },
      'Casa & Festa'
    );
    expect(salonHtml).toContain('@page { size: A4 portrait;');
    expect(salonHtml).toContain('print-color-adjust: exact');
  });

  it('valida schema IPC e formata feedback/fluxo de exportação de PDF imprimível', async () => {
    expect(
      ExportPdfPayloadSchema.safeParse({
        fileName: 'Relatorio_Mensal.pdf',
        pageMode: 'a4-landscape',
      }).success
    ).toBe(true);
    expect(
      ExportPdfPayloadSchema.safeParse({
        fileName: '',
        pageMode: 'a4-portrait',
      }).success
    ).toBe(false);
    expect(
      ExportPdfPayloadSchema.safeParse({
        fileName: 'Doc.pdf',
        pageMode: 'carta-invalida',
      }).success
    ).toBe(false);

    expect(formatPdfExportFeedback({ ok: false, canceled: true })).toBeNull();
    expect(
      formatPdfExportFeedback({ ok: true, savedPath: '/home/user/Documentos/Contrato_01.pdf' })
    ).toEqual({
      message: 'PDF "Contrato_01.pdf" salvo com sucesso.',
      tone: 'success',
    });
    expect(
      formatPdfExportFeedback({ ok: true, fallbackToPrintDialog: true })
    ).toEqual({
      message: 'No navegador, escolha "Salvar como PDF" na janela de impressão.',
      tone: 'info',
    });

    const exportPdfMock = vi.fn().mockResolvedValue({
      ok: true,
      savedPath: 'C:\\Users\\demo\\Documents\\Romaneio_2026-12-20.pdf',
    });
    const fakeAttrs = new Map<string, string>();
    const fakeBody = {
      getAttribute: (k: string) => fakeAttrs.get(k) ?? null,
      setAttribute: (k: string, v: string) => {
        fakeAttrs.set(k, v);
      },
      removeAttribute: (k: string) => {
        fakeAttrs.delete(k);
      },
    };
    const fakeWindow = {
      ldDesktop: { isDesktop: true, exportPdf: exportPdfMock },
      setTimeout: globalThis.setTimeout.bind(globalThis),
    };
    const fakeDoc = {
      title: 'Original',
      body: fakeBody,
    };

    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { window?: unknown }).window = fakeWindow;
    (globalThis as { document?: unknown }).document = fakeDoc;

    try {
      const liveRes = await exportCurrentViewAsPdf('Relatorio: Mensal/2026', 'a4-landscape');
      expect(liveRes.ok).toBe(true);
      expect(exportPdfMock).toHaveBeenCalledWith({
        fileName: 'Relatorio_ Mensal_2026.pdf',
        pageMode: 'a4-landscape',
      });
      expect(fakeDoc.title).toBe('Original');
      expect(fakeBody.getAttribute('data-ld-print-mode')).toBeNull();

      const htmlRes = await exportHtmlDocumentAsPdf(
        '<html><head><title>Romaneio</title></head><body><h1>Carga</h1></body></html>',
        'Romaneio_2026-12-20',
        'a4-portrait'
      );
      expect(htmlRes.ok).toBe(true);
      const lastCall = exportPdfMock.mock.calls[1]?.[0] as {
        fileName: string;
        pageMode: string;
        html: string;
      };
      expect(lastCall.fileName).toBe('Romaneio_2026-12-20.pdf');
      expect(lastCall.pageMode).toBe('a4-portrait');
      expect(lastCall.html).toContain("script-src 'none'");
      expect(lastCall.html).toContain('@page { size: A4 portrait;');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
      (globalThis as { document?: unknown }).document = prevDoc;
    }

    const quoteModalHtml = renderToStaticMarkup(
      React.createElement(QuotePdfPreviewModal, {
        quote: DEFAULT_QUOTES[0],
        onClose: () => {},
        onToggleUnit: () => {},
        onNotify: () => {},
      })
    );
    expect(quoteModalHtml).toContain('Fechar prévia do orçamento');
    expect(quoteModalHtml).toContain('Baixar PDF');
    expect(quoteModalHtml).toContain('Imprimir');
  });

  it('renderiza ContractA4Pages em páginas A4 equilibradas com quadro resumo e sem marcadores duplicados nos anexos', () => {
    const rental = DEFAULT_RENTALS[0];
    const template = DEFAULT_CONTRACT_TEMPLATES[1];
    const generated = buildContractContentFromRental(
      rental,
      DEFAULT_COMPANY_INFO,
      undefined,
      DEFAULT_RENTAL_RULES,
      template
    );
    const doc: RentalContractDocument = {
      id: 'ctr-test-1',
      numero: 'CTR-2026-0099',
      versao: 1,
      rentalId: rental.id,
      rentalNumero: rental.numero,
      templateId: template.id,
      templateKind: template.kind,
      templateNome: template.nome,
      status: 'assinado',
      clienteNome: rental.clienteNome,
      clienteDocumento: '123.456.789-00',
      clienteTelefone: rental.clienteTelefone,
      clienteEmail: 'cliente@exemplo.com',
      totalCents: rental.totalCents,
      sinalCents: rental.sinalSugeridoCents,
      saldoCents: rental.saldoCents,
      caucaoCents: rental.caucaoCents,
      dataRetirada: rental.dataRetirada,
      dataEvento: rental.dataEvento,
      dataDevolucaoPrevista: rental.dataDevolucaoPrevista,
      itensCount: rental.itens.length,
      itensResumo: rental.itens.map((item) => ({
        codigo: item.codigo,
        nome: item.nome,
        quantidade: item.quantidade,
        estadoSaida: 'A',
        valorUnitarioCents: item.valorUnitarioCents,
        valorReposicaoCents: item.valorReposicaoCents,
      })),
      introducao: generated.introducao,
      clausulas: generated.clausulas,
      anexos: generated.anexos,
      assinaturaEmpresaNome: 'Casa & Festa',
      assinaturaClienteNome: rental.clienteNome,
      testemunha1: 'João Teste',
      testemunha2: 'Maria Teste',
      codigoVerificacao: 'ZNC-1111-2222-3333',
      hashSha256: 'a'.repeat(64),
      historico: [],
      criadoEm: '2026-12-20T10:00:00.000Z',
      atualizadoEm: '2026-12-20T10:00:00.000Z',
      demonstracao: true,
    };

    const html = renderToStaticMarkup(
      React.createElement(ContractA4Pages, {
        doc,
        company: {
          ...DEFAULT_COMPANY_INFO,
          nomeFantasia: 'Casa & Festa',
        },
        printHeader: 'Atendimento Eventos · Matriz',
        printFooter: 'Rodapé <oficial> do contrato',
      })
    );

    const pageMatches = html.match(/class="[^"]*\bld-print-page\b[^"]*"/g) ?? [];
    expect(pageMatches).toHaveLength(4);
    expect(html).toContain('Página 1 de 4');
    expect(html).toContain('Página 2 de 4');
    expect(html).toContain('Página 3 de 4');
    expect(html).toContain('Página 4 de 4');
    expect(html).toContain('Locatário(a) e Contato');
    expect(html).toContain('Cronograma da Locação');
    expect(html).toContain('Resumo Financeiro (Valor Único)');
    expect(html).toContain('Contrato CTR-2026-0099 — Cláusulas 5 a 10');
    expect(html).toContain('Contrato CTR-2026-0099 — Cláusulas 11 a 16');
    expect(html).toContain(CONTRACT_LEGAL_WARNING);
    expect(html).toContain('Rodapé &lt;oficial&gt; do contrato');
    expect(html).toContain('Antecedência de 30 dias ou mais');
    expect(html).not.toContain('• Antecedência de 30 dias ou mais');
    expect(html).toContain('ZNC-1111-2222-3333');
  });

  it('garante padrão eco-white (100% branco, sem cortes, nowrap e paridade Imprimir vs Baixar PDF) em CSS, exportador HTML e nos 7 geradores', async () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const printIdx = css.indexOf('@media print {');
    const captureIdx = css.indexOf("body[data-ld-pdf-capture='1']");
    expect(printIdx).toBeGreaterThan(-1);
    expect(captureIdx).toBeGreaterThan(printIdx);

    const printBlock = css.slice(printIdx, captureIdx);
    const captureBlock = css.slice(captureIdx);

    for (const block of [printBlock, captureBlock]) {
      expect(block).toContain('#FFFFFF');
      expect(block).toContain('background-image: none !important;');
      expect(block).toContain('#CBD5E1');
      expect(block).toContain('overflow: visible !important;');
      expect(block).toContain('height: auto !important;');
      expect(block).toContain('max-height: none !important;');
      expect(block).toContain('white-space: nowrap !important;');
      expect(block).toContain('display: table-header-group !important;');
      expect(block).toContain('.ld-print-bar-track');
      expect(block).toContain('.ld-print-bar-fill');
    }
    expect(printBlock).toContain('break-inside: avoid !important;');
    expect(printBlock).toContain('page-break-inside: avoid !important;');

    const company = { ...DEFAULT_COMPANY_INFO, nomeFantasia: 'Casa & Festa' };
    const docs = [
      buildClientEventPortalHtml({
        rental: DEFAULT_RENTALS[0],
        company,
        rules: DEFAULT_RENTAL_RULES,
        clientItems: [],
        options: {
          incluirValores: true,
          incluirReposicao: true,
          incluirPix: true,
          incluirRegras: true,
          incluirChecklistCliente: false,
        },
      }),
      buildPurchaseOrderHtml({
        order: {
          id: 'po-eco',
          numero: 'CMP-2026-0002',
          supplierId: 's1',
          supplierNome: 'Fornecedor Eco',
          supplierTelefone: '',
          dataEmissao: '2026-12-20',
          previsaoEntrega: '2026-12-24',
          status: 'enviado',
          freteCents: 0,
          descontoCents: 0,
          totalCents: 10000,
          observacoes: '',
          itens: [],
        },
        company,
      }),
      buildLoyaltyReportHtml({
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
      }),
      buildExecutiveFinanceHtml({
        company,
        monthPrefix: '2026-12',
        goal: {
          monthPrefix: '2026-12',
          metaCents: 1000000,
          realizadoCents: 500000,
          previstoAbertoCents: 500000,
          projecaoTotalCents: 1000000,
          faltaCents: 500000,
          atingimentoPercent: 50,
          projecaoPercent: 100,
          diasRestantes: 10,
          ritmoDiarioNecessarioCents: 50000,
          status: 'no_ritmo',
        },
        aging: {
          totalOpenCents: 500000,
          totalOverdueCents: 0,
          overdueCount: 0,
          dueTodayCents: 0,
          dueTodayCount: 0,
          delinquencyRatePercent: 0,
          buckets: [],
        },
        horizons: [],
      }),
      buildManifestHtml({
        company,
        date: '2026-12-20',
        motorista: 'Marcos',
        stops: [],
        consolidated: [],
        observacoes: '',
      }),
      buildSalonPrintableHtml(
        {
          id: 'sal-eco',
          nome: 'Salão Eco',
          localNome: 'Centro',
          eventoTipo: 'Casamento',
          widthM: 10,
          lengthM: 12,
          gridStepM: 0.25,
          targetGuests: 80,
          observacoes: '',
          elements: [],
          atualizadoEm: '2026-12-20T10:00:00.000Z',
        },
        {
          areaM2: 120,
          totalSeats: 0,
          seatCoveragePercent: 0,
          elementCount: 0,
          occupiedAreaM2: 0,
          circulationPercent: 100,
          collisions: [],
          stockChecks: [],
          hasStockAlert: false,
        },
        'Casa & Festa'
      ),
      buildAccountantSummaryHtml(
        {
          monthPrefix: '2026-12',
          dre: {
            monthPrefix: '2026-12',
            receitaLocacoesCents: 100000,
            receitaPdvCents: 20000,
            receitaOutrosCents: 0,
            receitaBrutaCents: 120000,
            deducoesEstornosCents: 0,
            receitaLiquidaCents: 120000,
            custosOperacionaisCents: 30000,
            despesasAdministrativasCents: 10000,
            comissoesCents: 5000,
            resultadoLiquidoCents: 75000,
            margemPercent: 62.5,
          },
          dailyRevenues: [],
          paymentMethods: [],
          expensesByAccount: [],
          customerBillings: [],
          deposits: [],
          totalDailyRevenueCents: 120000,
          totalByPaymentMethodCents: 120000,
          totalCustomerBillingCents: 120000,
          totalExpensesCents: 40000,
          totalRetainedDepositsCents: 0,
          reconciled: true,
        },
        'Casa & Festa'
      ),
    ];

    for (const html of docs) {
      expect(html).toContain('#FFFFFF');
      expect(html).toContain('#CBD5E1');
      expect(html).not.toMatch(/#071654|#071342|#3B1FA6|#F1F5FC|#F5F8FE|#F1F5F9/i);
      expect(html).toMatch(/white-space\s*:\s*nowrap/i);
      expect(html).toMatch(/break-inside\s*:\s*avoid/i);
      expect(html).toMatch(/page-break-inside\s*:\s*avoid/i);
    }

    const exportPdfMock = vi.fn().mockResolvedValue({ ok: true, savedPath: '/tmp/doc.pdf' });
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { window?: unknown }).window = {
      ldDesktop: { isDesktop: true, exportPdf: exportPdfMock },
    };
    (globalThis as { document?: unknown }).document = { title: 'Doc' };
    try {
      await exportHtmlDocumentAsPdf(docs[6], 'Resumo_Contabil', 'a4-portrait');
      const sent = exportPdfMock.mock.calls[0]?.[0] as { html: string };
      expect(sent.html).toContain('background: #FFFFFF !important;');
      expect(sent.html).toContain('background-image: none !important;');
      expect(sent.html).toContain('border-color: #CBD5E1 !important;');
      expect(sent.html).toContain('overflow: visible !important;');
      expect(sent.html).toContain('white-space: nowrap !important;');
      expect(sent.html).toContain('break-inside: avoid !important;');
      expect(sent.html).toContain('display: table-header-group !important;');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });
});

