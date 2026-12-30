import { describe, expect, it } from 'vitest';
import {
  buildCsvContent,
  buildMinimalXlsxBytes,
  buildReportShareText,
} from '../src/modules/relatorios/exportHelpers';
import {
  buildReportOutput,
  REPORT_CATALOG,
  resolvePeriodRange,
} from '../src/modules/relatorios/reportsEngine';
import { DEFAULT_RENTAL_RULES } from '../src/modules/acesso/defaults';
import { DEFAULT_CATALOG_ITEMS, DEFAULT_CATEGORIES } from '../src/modules/catalogo/defaults';
import { DEFAULT_CUSTOMERS } from '../src/modules/clientes/defaults';
import { DEFAULT_LOST_DEMAND, DEFAULT_MAINTENANCE_ORDERS } from '../src/modules/estoque/defaults';
import { computeMonthlyDre } from '../src/modules/financeiro/financeCalculations';
import { DEFAULT_MANUAL_RECEIVABLES, DEFAULT_PAYABLES } from '../src/modules/financeiro/defaults';
import { buildAllPayables, buildAllReceivables } from '../src/modules/financeiro/financeStore';
import { DEFAULT_RENTALS } from '../src/modules/locacao/defaults';
import { DEFAULT_DAILY_STEPS } from '../src/modules/operacao/defaults';
import { useQuotesStore } from '../src/modules/orcamentos/quotesStore';

describe('Módulo de Relatórios (Prompt 19)', () => {
  const todayIso = '2026-12-19';

  it('resolve períodos e janelas comparativas corretamente', () => {
    const hoje = resolvePeriodRange('hoje', todayIso);
    expect(hoje.startIso).toBe('2026-12-19');
    expect(hoje.prevEndIso).toBe('2026-12-18');
    expect(hoje.totalDays).toBe(1);

    const semana = resolvePeriodRange('semana', todayIso);
    expect(semana.totalDays).toBe(7);
    expect(semana.startIso).toBe('2026-12-13');

    const mes = resolvePeriodRange('mes', todayIso);
    expect(mes.startIso).toBe('2026-12-01');
    expect(mes.endIso).toBe('2026-12-31');
    expect(mes.prevStartIso < '2026-12-01').toBe(true);

    const personalizado = resolvePeriodRange('personalizado', todayIso, '2026-12-10', '2026-12-05');
    expect(personalizado.endIso).toBe('2026-12-10');
  });

  it('gera todas as 11 categorias com resumo de 1 linha, atenção, ROI e utilização', () => {
    const period = resolvePeriodRange('mes', todayIso);
    const receivables = buildAllReceivables({
      rentals: DEFAULT_RENTALS,
      addendums: [],
      sales: [],
      manualReceivables: DEFAULT_MANUAL_RECEIVABLES,
      linkedOverrides: {},
      rentalRules: DEFAULT_RENTAL_RULES,
      todayIso,
    });
    const payables = buildAllPayables(DEFAULT_PAYABLES, todayIso);
    const dre = computeMonthlyDre({
      monthPrefix: '2026-12',
      receivables,
      payables,
      commissionsCents: 0,
    });

    const source = {
      todayIso,
      period,
      rentals: DEFAULT_RENTALS,
      addendums: [],
      quotes: useQuotesStore.getState().quotes,
      sales: [],
      register: null,
      pastRegisters: [],
      products: DEFAULT_CATALOG_ITEMS,
      categories: DEFAULT_CATEGORIES,
      customers: DEFAULT_CUSTOMERS,
      maintenanceOrders: DEFAULT_MAINTENANCE_ORDERS,
      lostDemands: DEFAULT_LOST_DEMAND,
      receivables,
      payables,
      dre,
      commissions: [],
      dailySteps: DEFAULT_DAILY_STEPS,
      cardsByRentalId: {},
      users: [],
      companyName: 'Empresa Exemplo',
    };

    expect(REPORT_CATALOG.length).toBe(11);

    for (const entry of REPORT_CATALOG) {
      const output = buildReportOutput(entry.id, source);
      expect(output.oneLineSummary.length).toBeGreaterThan(10);
      expect(output.attentionCallout.length).toBeGreaterThan(10);
      expect(output.kpis).toHaveLength(4);
      expect(output.columns.length).toBeGreaterThanOrEqual(3);
      expect(output.rows.length).toBeGreaterThan(0);

      if (entry.id === 'resumo_dono') {
        expect(output.whatsappText).toContain('Resumo Executivo Empresa Exemplo');
      }
      if (entry.id === 'roi') {
        const hasRecommendation = output.rows.some(
          (r) =>
            String(r[5]).includes('Comprar mais') ||
            String(r[5]).includes('Manter') ||
            String(r[5]).includes('vender/descartar')
        );
        expect(hasRecommendation).toBe(true);
      }
      if (entry.id === 'estoque') {
        expect(output.kpis[1].value).toContain('%');
      }
    }
  });

  it('gera CSV com BOM UTF-8 e XLSX OOXML válido sem dependências externas', () => {
    const csv = buildCsvContent(['Produto', 'Valor'], [['Painel; Redondo', 'R$ 120,00']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Painel; Redondo";R$ 120,00');

    const xlsx = buildMinimalXlsxBytes('ROI/Teste', ['Produto', 'Qtd'], [['Vaso Dourado', 4]]);
    // Assinatura ZIP PK\x03\x04
    expect(xlsx[0]).toBe(0x50);
    expect(xlsx[1]).toBe(0x4b);
    expect(xlsx[2]).toBe(0x03);
    expect(xlsx[3]).toBe(0x04);
    const decoded = new TextDecoder().decode(xlsx);
    expect(decoded).toContain('xl/worksheets/sheet1.xml');
    expect(decoded).toContain('Vaso Dourado');
  });

  it('gera texto compartilhável completo com indicadores, destaque e linhas', () => {
    const text = buildReportShareText(
      {
        title: 'Locações e Contratos',
        categoryGroup: 'Comercial',
        oneLineSummary: 'Resumo do período',
        attentionCallout: '2 devoluções em atraso.',
        kpis: [{ label: 'Locações no período', value: '3', deltaLabel: '+100% vs ant.' }],
        columns: ['Contrato', 'Cliente', 'Status', 'Total'],
        rows: [['LOC-2026-0142', 'Lucas & Camila', 'Locado', 'R$ 2.100,00']],
      },
      'LocaDecora Er. Jr',
      'Mês atual (12/2026)'
    );

    expect(text).toContain('LocaDecora Er. Jr — Locações e Contratos');
    expect(text).toContain('Mês atual (12/2026)');
    expect(text).toContain('Locações no período: *3*');
    expect(text).toContain('2 devoluções em atraso.');
    expect(text).toContain('LOC-2026-0142');
    expect(text).toContain('Locado');
  });

  it('normaliza eventoTipo e origem vazios para "Não informado" evitando linhas em branco na impressão', () => {
    const period = resolvePeriodRange('mes', todayIso);
    const rentalWithBlankType = {
      ...DEFAULT_RENTALS[0],
      id: 'rent-blank-type',
      numero: 'LOC-2026-9999',
      eventoTipo: '   ',
      dataEvento: '2026-12-19',
    };
    const customerWithBlankOrigin = {
      ...DEFAULT_CUSTOMERS[0],
      id: 'cust-blank-origin',
      nome: 'Cliente Sem Origem',
      origem: '  ' as unknown as (typeof DEFAULT_CUSTOMERS)[number]['origem'],
    };
    const receivables = buildAllReceivables({
      rentals: [rentalWithBlankType],
      addendums: [],
      sales: [],
      manualReceivables: [],
      linkedOverrides: {},
      rentalRules: DEFAULT_RENTAL_RULES,
      todayIso,
    });
    const payables = buildAllPayables([], todayIso);
    const dre = computeMonthlyDre({
      monthPrefix: '2026-12',
      receivables,
      payables,
      commissionsCents: 0,
    });

    const locReport = buildReportOutput('locacoes', {
      todayIso,
      period,
      rentals: [rentalWithBlankType],
      addendums: [],
      quotes: [],
      sales: [],
      register: null,
      pastRegisters: [],
      products: DEFAULT_CATALOG_ITEMS,
      categories: DEFAULT_CATEGORIES,
      customers: [customerWithBlankOrigin],
      maintenanceOrders: [],
      lostDemands: [],
      receivables,
      payables,
      dre,
      commissions: [],
      dailySteps: [],
      cardsByRentalId: {},
      users: [],
      companyName: 'Empresa Exemplo',
    });

    expect(locReport.chartData.some((d) => String(d.nome).trim() === '')).toBe(false);
    expect(locReport.chartData.some((d) => d.nome === 'Não informado')).toBe(true);
    expect(locReport.rows[0]?.[2]).toBe('Não informado');

    const cliReport = buildReportOutput('clientes', {
      todayIso,
      period,
      rentals: [rentalWithBlankType],
      addendums: [],
      quotes: [],
      sales: [],
      register: null,
      pastRegisters: [],
      products: DEFAULT_CATALOG_ITEMS,
      categories: DEFAULT_CATEGORIES,
      customers: [customerWithBlankOrigin],
      maintenanceOrders: [],
      lostDemands: [],
      receivables,
      payables,
      dre,
      commissions: [],
      dailySteps: [],
      cardsByRentalId: {},
      users: [],
      companyName: 'Empresa Exemplo',
    });

    expect(cliReport.chartData.some((d) => String(d.nome).trim() === '')).toBe(false);
    expect(cliReport.chartData.some((d) => d.nome === 'Não informado')).toBe(true);
    expect(cliReport.rows[0]?.[1]).toBe('Não informado');
  });
});

