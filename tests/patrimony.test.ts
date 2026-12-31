import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NAV_ITEMS, type NavRouteId } from '../src/design/tokens';
import { useAccessStore } from '../src/modules/acesso/accessStore';
import { DEFAULT_RENTAL_RULES, DEFAULT_ROLES } from '../src/modules/acesso/defaults';
import { setHeadlessTestModeForTests } from '../src/modules/acesso/permissions';
import type { RoleId, TeamUser } from '../src/modules/acesso/types';
import { useCatalogStore } from '../src/modules/catalogo/catalogStore';
import { useStockStore } from '../src/modules/estoque/stockStore';
import { useFinanceStore } from '../src/modules/financeiro/financeStore';
import { resolveRentalLineScan } from '../src/modules/locacao/rentalScan';
import { useRentalsStore } from '../src/modules/locacao/rentalsStore';
import { answerOfflineQuestion } from '../src/modules/assistente/assistantEngine';
import { runGlobalSearch } from '../src/modules/painel/dashboardEngine';
import {
  computeInternalAssetDepreciation,
  suggestNextInternalAssetCode,
  usePatrimonyAssetsStore,
} from '../src/modules/patrimonio/internalAssetsStore';
import {
  buildPatrimonySpreadsheetData,
  computeEnterpriseBalanceSheet,
  computePatrimonyOverview,
} from '../src/modules/patrimonio/patrimonyEngine';
import { PatrimonyOfficialReportModal } from '../src/modules/patrimonio/PatrimonyBalanceAndReportModal';
import { UnitDetailModal } from '../src/modules/patrimonio/PatrimonyModals';
import { PatrimonyView } from '../src/modules/patrimonio/PatrimonyView';

function setActiveRole(roleId: RoleId) {
  const user: TeamUser = {
    id: `user-${roleId}`,
    nome: `Usuário ${roleId}`,
    email: `${roleId}@example.com`,
    telefone: '(11) 99999-0000',
    cargo: roleId,
    papelId: roleId,
    ativo: true,
    comissaoPercent: 0,
    pinPdv: '1234',
    senhaHash: 'hash-test',
    demonstracao: false,
  };
  useAccessStore.setState({
    roles: DEFAULT_ROLES.map((r) => ({
      ...r,
      modules: { ...r.modules },
      sensitive: { ...r.sensitive },
    })),
    users: [user],
    currentUserId: user.id,
    isAuthenticated: true,
    rentalRules: { ...DEFAULT_RENTAL_RULES },
  });
}

describe('Módulo de Patrimônio — Menu lateral, etiquetas QR/EAN, bipagem, payback, ficha e baixas', () => {
  beforeEach(() => {
    setHeadlessTestModeForTests(true);
    setActiveRole('admin');
    useCatalogStore.getState().resetDemoCatalog();
    useStockStore.getState().resetDemoStock();
    useRentalsStore.getState().resetDemoRentals();
    usePatrimonyAssetsStore.getState().resetPatrimonyAssets();
  });

  afterEach(() => {
    setHeadlessTestModeForTests(false);
  });

  it('posiciona Patrimônio no menu lateral logo abaixo de Estoque e libera permissões padrão', () => {
    const estoqueIndex = NAV_ITEMS.findIndex((i) => i.id === 'estoque');
    const patrimonioIndex = NAV_ITEMS.findIndex((i) => i.id === 'patrimonio');
    expect(estoqueIndex).toBeGreaterThanOrEqual(0);
    expect(patrimonioIndex).toBe(estoqueIndex + 1);
    expect(NAV_ITEMS[patrimonioIndex].label).toBe('Patrimônio');

    for (const roleId of ['admin', 'gerente', 'operacao', 'financeiro'] as RoleId[]) {
      const role = DEFAULT_ROLES.find((r) => r.id === roleId);
      expect(role?.modules.patrimonio).toContain('ver');
    }
  });

  it('gera etiquetas, registra bipagem de conferência, salva notas e histórico da peça', () => {
    const catalog = useCatalogStore.getState();
    const product = catalog.items.find((i) => i.tipo !== 'servico');
    expect(product).toBeDefined();

    const created = catalog.generateUnitsForProduct(product!.id, 2);
    expect(created).toHaveLength(2);
    expect(created[0].numeroPatrimonio).toContain(product!.codigo);
    expect(created[0].codigoBarras).toHaveLength(13);

    // Bipagem via código de barras EAN-13
    const scanOk = catalog.registerUnitAuditScan(created[0].codigoBarras, 'Erasmo');
    expect(scanOk.found).toBe(true);
    expect(scanOk.unit?.ultimaConferenciaEm).toBeTruthy();
    expect(scanOk.unit?.historico?.[0].acao).toBe('Conferência por leitura');

    const scanMissing = catalog.registerUnitAuditScan('NAO-EXISTE-999', 'Erasmo');
    expect(scanMissing.found).toBe(false);

    // Atualiza nota e status mantendo histórico
    catalog.updateUnitNote(product!.id, created[0].id, 'Estante A2', 'Erasmo');
    catalog.updateUnitStatus(product!.id, created[0].id, 'manutencao', 'Erasmo', 'Ajuste de pino');
    catalog.updateUnitStatus(product!.id, created[1].id, 'baixa', 'Erasmo');

    const refreshedProd = useCatalogStore.getState().items.find((i) => i.id === product!.id)!;
    const unit0 = refreshedProd.unidades.find((u) => u.id === created[0].id)!;
    expect(unit0.observacao).toBe('Ajuste de pino');
    expect(unit0.historico?.length).toBeGreaterThanOrEqual(3);

    const overview = computePatrimonyOverview(
      useCatalogStore.getState().items,
      useCatalogStore.getState().categories,
      useRentalsStore.getState().rentals,
      useStockStore.getState().maintenanceOrders,
      '2026-12-30'
    );

    expect(overview.totalPurchaseCostCents).toBeGreaterThan(0);
    expect(overview.totalReplacementCents).toBeGreaterThan(0);
    expect(overview.unitCounts.total).toBeGreaterThanOrEqual(2);
    expect(overview.unitCounts.manutencao).toBeGreaterThanOrEqual(1);
    expect(overview.unitCounts.baixa).toBeGreaterThanOrEqual(1);
    expect(overview.damageEntries.some((d) => d.referencia === created[0].numeroPatrimonio)).toBe(
      true
    );

    catalog.removeUnit(product!.id, created[1].id);
    const afterRemove = useCatalogStore.getState().items.find((i) => i.id === product!.id)!;
    expect(afterRemove.unidades.some((u) => u.id === created[1].id)).toBe(false);
  });

  it('calcula payback, depreciação, dias parado e gera dados de planilha respeitando verCustosELucro', () => {
    const overview = computePatrimonyOverview(
      useCatalogStore.getState().items,
      useCatalogStore.getState().categories,
      useRentalsStore.getState().rentals,
      useStockStore.getState().maintenanceOrders,
      '2026-12-30'
    );

    expect(overview.totalDepreciatedCostCents).toBeLessThanOrEqual(overview.totalPurchaseCostCents);
    expect(overview.productRows.length).toBeGreaterThan(0);

    const adminSheet = buildPatrimonySpreadsheetData(overview.productRows, true);
    expect(adminSheet.columns).toContain('Custo Total');
    expect(adminSheet.columns).toContain('Payback (%)');
    expect(adminSheet.rows.length).toBe(overview.productRows.length);

    const restrictedSheet = buildPatrimonySpreadsheetData(overview.productRows, false);
    expect(restrictedSheet.columns).not.toContain('Custo Total');
    expect(restrictedSheet.columns).not.toContain('Payback (%)');
    expect(restrictedSheet.columns).toContain('Reposição Total');
  });

  it('renderiza PatrimonyView e UnitDetailModal respeitando verCustosELucro (admin vs operacao)', () => {
    const catalog = useCatalogStore.getState();
    const product = catalog.items.find((i) => i.tipo !== 'servico')!;
    const [unit] = catalog.generateUnitsForProduct(product.id, 1);

    const adminHtml = renderToStaticMarkup(
      React.createElement(PatrimonyView, {
        actorName: 'Administrador',
        onOpenReports: () => {},
        onNotify: () => {},
      })
    );
    expect(adminHtml).toContain('Patrimônio');
    expect(adminHtml).toContain('Excel (.xlsx)');
    expect(adminHtml).toContain('Depreciado est.:');
    expect(adminHtml).toContain('Payback');

    const labelsTabHtml = renderToStaticMarkup(
      React.createElement(PatrimonyView, {
        actorName: 'Administrador',
        onOpenReports: () => {},
        onNotify: () => {},
        initialTab: 'Etiquetas e peças',
      })
    );
    expect(labelsTabHtml).toContain('Bipar etiqueta:');
    expect(labelsTabHtml).toContain('A4 Compacta (4 colunas)');
    expect(labelsTabHtml).toContain('Modo Conferência do Galpão');

    const damagesTabHtml = renderToStaticMarkup(
      React.createElement(PatrimonyView, {
        actorName: 'Administrador',
        onOpenReports: () => {},
        onNotify: () => {},
        initialTab: 'Avarias e baixas',
      })
    );
    expect(damagesTabHtml).toContain('Registrar Conserto / Baixa');

    const overview = computePatrimonyOverview(
      useCatalogStore.getState().items,
      useCatalogStore.getState().categories,
      useRentalsStore.getState().rentals,
      useStockStore.getState().maintenanceOrders
    );
    const entry = overview.taggedUnits.find((u) => u.unit.id === unit.id)!;
    const modalHtml = renderToStaticMarkup(
      React.createElement(UnitDetailModal, {
        entry,
        canViewCosts: true,
        onClose: () => {},
        onChangeStatus: () => {},
        onSaveNote: () => {},
        onOpenDamageModal: () => {},
      })
    );
    expect(modalHtml).toContain(unit.numeroPatrimonio);
    expect(modalHtml).toContain('Histórico da peça');
    expect(modalHtml).toContain('Abrir O.S. de Conserto');

    setActiveRole('operacao'); // verCustosELucro = false
    const operacaoHtml = renderToStaticMarkup(
      React.createElement(PatrimonyView, {
        actorName: 'Operação',
        onOpenReports: () => {},
        onNotify: () => {},
      })
    );
    expect(operacaoHtml).toContain('Acesso restrito');
    expect(operacaoHtml).not.toContain('Depreciado est.:');
  });

  it('busca global (Ctrl+K) localiza etiqueta patrimonial e direciona para a rota patrimonio', () => {
    const catalog = useCatalogStore.getState();
    const product = catalog.items.find((i) => i.tipo !== 'servico')!;
    const [unit] = catalog.generateUnitsForProduct(product.id, 1);

    const allowed = new Set<NavRouteId>(NAV_ITEMS.map((i) => i.id));
    const results = runGlobalSearch({
      query: unit.numeroPatrimonio,
      allowedRoutes: allowed,
      navItems: NAV_ITEMS,
      customers: [],
      rentals: [],
      quotes: [],
      products: useCatalogStore.getState().items,
      kits: [],
    });

    const hit = results.find((r) => r.id === `unit-${unit.id}`);
    expect(hit).toBeDefined();
    expect(hit?.route).toBe('patrimonio');
    expect(hit?.badge).toBe('Patrimônio');
  });

  it('gerencia bens internos (cadastro, depreciação, bipagem, venda) e calcula Balanço Patrimonial real', () => {
    const store = usePatrimonyAssetsStore.getState();
    expect(suggestNextInternalAssetCode(store.assets)).toBe('BEM-001');

    const van = store.saveAsset({
      nome: 'Van Fiat Ducato Cargo',
      categoria: 'veiculo',
      numeroSerie: 'ABC1D23',
      localizacao: 'Garagem Galpão',
      responsavel: 'Erasmo',
      dataCompra: '2025-12-30',
      notaFiscal: 'NF-4490',
      valorCompraCents: 10_000_000, // R$ 100.000,00
      vidaUtilMeses: 60,
      saldoFinanciadoCents: 3_000_000, // R$ 30.000,00 de financiamento
      garantiaAte: '2027-01-10', // <= 30 dias de 2026-12-30
      seguroApolice: 'AP-9988',
      seguroVencimento: '2027-01-15', // <= 30 dias de 2026-12-30
      status: 'ativo',
      valorVendaCents: 0,
      observacao: 'Frota principal de entregas',
    });

    expect(van.codigo).toBe('BEM-001');
    expect(van.codigoBarras).toHaveLength(13);
    expect(suggestNextInternalAssetCode(usePatrimonyAssetsStore.getState().assets)).toBe('BEM-002');

    const dep = computeInternalAssetDepreciation(van, '2026-12-30');
    expect(dep.ageMonths).toBe(12);
    expect(dep.depreciatedCents).toBe(8_000_000); // 12/60 = 20% depreciação

    const scanned = usePatrimonyAssetsStore.getState().scanInternalAsset(van.codigoBarras);
    expect(scanned.found).toBe(true);
    expect(scanned.asset?.ultimaConferenciaEm).toBeTruthy();

    const overview = computePatrimonyOverview(
      useCatalogStore.getState().items,
      useCatalogStore.getState().categories,
      useRentalsStore.getState().rentals,
      useStockStore.getState().maintenanceOrders,
      '2026-12-30'
    );

    const balance = computeEnterpriseBalanceSheet({
      overview,
      internalAssets: usePatrimonyAssetsStore.getState().assets,
      accounts: [
        {
          id: 'acc-1',
          nome: 'Banco Principal',
          tipo: 'banco',
          saldoInicialCents: 2_500_000,
          ativo: true,
        },
      ],
      receivables: [
        {
          id: 'r-1',
          codigo: 'REC-1',
          origem: 'manual',
          clienteNome: 'Cliente A',
          descricao: 'Saldo',
          parcelaAtual: 1,
          totalParcelas: 1,
          vencimento: '2027-01-15',
          valorOriginalCents: 500_000,
          valorPagoCents: 0,
          jurosPercentMes: 0,
          multaPercent: 0,
          manual: true,
          diasAtraso: 0,
          jurosCents: 0,
          multaCents: 0,
          saldoAbertoCents: 500_000,
          valorAtualizadoCents: 500_000,
          status: 'a_vencer',
        },
      ],
      payables: [
        {
          id: 'p-1',
          codigo: 'PAG-1',
          supplierNome: 'Fornecedor X',
          categoria: 'Outros',
          centroCusto: 'Administrativo',
          descricao: 'Energia',
          vencimento: '2027-01-10',
          valorCents: 200_000,
          valorPagoCents: 0,
          recorrencia: 'unica',
          diasAtraso: 0,
          saldoAbertoCents: 200_000,
          status: 'a_vencer',
        },
      ],
      deposits: [
        {
          id: 'dep-1',
          rentalId: 'rent-1',
          rentalNumero: 'LOC-001',
          clienteNome: 'Cliente A',
          valorCents: 100_000,
          valorDevolvidoCents: 0,
          valorRetidoCents: 0,
          contaId: 'acc-1',
          dataRecebimento: '2026-12-20',
          status: 'retido',
        },
      ],
      referenceTodayIso: '2026-12-30',
    });

    expect(balance.internalAssetsActiveCount).toBe(1);
    expect(balance.internalAssetsDepreciatedCents).toBe(8_000_000);
    expect(balance.cashAndBankCents).toBe(2_500_000);
    expect(balance.receivablesOpenCents).toBe(500_000);
    expect(balance.payablesOpenCents).toBe(200_000);
    expect(balance.internalAssetsFinancedDebtCents).toBe(3_000_000);
    expect(balance.retainedDepositsCents).toBe(100_000);
    expect(balance.totalGoodsCurrentCents + balance.totalRightsCents - balance.totalObligationsCents).toBe(
      balance.netWorthCents
    );
    expect(balance.expiringAlerts).toHaveLength(2); // garantia e seguro vencendo em <= 30d

    // Venda do bem zera financiamento e remove do ativo
    usePatrimonyAssetsStore.getState().updateAssetStatus(van.id, 'vendido', {
      valorVendaCents: 8_200_000,
    });
    const soldAsset = usePatrimonyAssetsStore.getState().assets.find((a) => a.id === van.id)!;
    expect(soldAsset.status).toBe('vendido');
    expect(soldAsset.saldoFinanciadoCents).toBe(0);
    expect(soldAsset.valorVendaCents).toBe(8_200_000);

    usePatrimonyAssetsStore.getState().removeAsset(van.id);
    expect(usePatrimonyAssetsStore.getState().assets).toHaveLength(0);
  });

  it('conecta bipagem de etiquetas na saída e devolução da locação atualizando status, locações, receita e avarias', () => {
    const catalog = useCatalogStore.getState();
    const product = catalog.items.find((i) => i.tipo !== 'servico')!;
    const [u1, u2] = catalog.generateUnitsForProduct(product.id, 2);

    const line = {
      id: 'line-scan-1',
      tipo: 'produto' as const,
      productId: product.id,
      codigo: product.codigo,
      nome: product.nome,
      quantidade: 2,
      valorUnitarioCents: 4500,
      valorReposicaoCents: product.valorReposicaoCents,
      subtotalCents: 9000,
      checkedOutQty: 2,
      returnedOkQty: 0,
      returnedBrokenQty: 0,
      returnedLostQty: 0,
    };

    const scanRes = resolveRentalLineScan(
      u1.codigoBarras,
      [line],
      useCatalogStore.getState().items,
      []
    );
    expect(scanRes.status).toBe('matched');
    if (scanRes.status === 'matched') {
      expect(scanRes.matchedBy).toBe('unidade');
      expect(scanRes.matchedProductId).toBe(product.id);
      expect(scanRes.matchedUnit?.id).toBe(u1.id);
    }

    const outCount = useCatalogStore.getState().applyRentalUnitsCheckout(
      [
        { productId: product.id, unitId: u1.id, rentalRevenueUnitCents: 4500 },
        { productId: product.id, unitId: u2.id, rentalRevenueUnitCents: 4500 },
      ],
      'LOC-9999',
      'Erasmo'
    );
    expect(outCount).toBe(2);

    const afterOut = useCatalogStore.getState().items.find((i) => i.id === product.id)!;
    const u1Out = afterOut.unidades.find((u) => u.id === u1.id)!;
    expect(u1Out.status).toBe('em_locacao');
    expect(u1Out.locacoesCount).toBe(1);
    expect(u1Out.receitaAcumuladaCents).toBe(4500);

    const backCount = useCatalogStore.getState().applyRentalUnitsReturn(
      [
        { productId: product.id, unitId: u1.id, outcome: 'ok' },
        { productId: product.id, unitId: u2.id, outcome: 'broken' },
      ],
      'LOC-9999',
      'Erasmo'
    );
    expect(backCount).toBe(2);

    const afterReturn = useCatalogStore.getState().items.find((i) => i.id === product.id)!;
    const u1Back = afterReturn.unidades.find((u) => u.id === u1.id)!;
    const u2Back = afterReturn.unidades.find((u) => u.id === u2.id)!;
    expect(u1Back.status).toBe('disponivel');
    expect(u1Back.avariasCount).toBe(0);
    expect(u2Back.status).toBe('manutencao');
    expect(u2Back.avariasCount).toBe(1);
    expect(u2Back.historico?.[0].acao).toContain('Devolução com avaria');
  });

  it('renderiza Balanço Patrimonial, Bens Internos e Laudo Oficial respeitando permissões', () => {
    usePatrimonyAssetsStore.getState().saveAsset({
      nome: 'Prateleira Industrial Aço',
      categoria: 'estrutura_galpao',
      numeroSerie: '',
      localizacao: 'Corredor A',
      responsavel: 'Admin',
      dataCompra: '2026-06-01',
      notaFiscal: 'NF-100',
      valorCompraCents: 350_000,
      vidaUtilMeses: 120,
      saldoFinanciadoCents: 0,
      garantiaAte: null,
      seguroApolice: '',
      seguroVencimento: null,
      status: 'ativo',
      valorVendaCents: 0,
      observacao: '',
    });

    const savedAssetsSnapshot = usePatrimonyAssetsStore.getState().assets;
    const balanceAdminHtml = renderToStaticMarkup(
      React.createElement(PatrimonyView, {
        actorName: 'Administrador',
        onOpenReports: () => {},
        onNotify: () => {},
        initialTab: 'Balanço patrimonial',
        internalAssets: savedAssetsSnapshot,
      })
    );
    expect(balanceAdminHtml).toContain('PATRIMÔNIO LÍQUIDO REAL');
    expect(balanceAdminHtml).toContain('Equação Patrimonial:');
    expect(balanceAdminHtml).toContain('Gerar Laudo Oficial');

    const internalAssetsHtml = renderToStaticMarkup(
      React.createElement(PatrimonyView, {
        actorName: 'Administrador',
        onOpenReports: () => {},
        onNotify: () => {},
        initialTab: 'Bens internos',
        internalAssets: savedAssetsSnapshot,
      })
    );
    expect(internalAssetsHtml).toContain('Prateleira Industrial Aço');
    expect(internalAssetsHtml).toContain('BEM-001');

    const overview = computePatrimonyOverview(
      useCatalogStore.getState().items,
      useCatalogStore.getState().categories,
      useRentalsStore.getState().rentals,
      useStockStore.getState().maintenanceOrders
    );
    const fin = useFinanceStore.getState();
    const balanceSheet = computeEnterpriseBalanceSheet({
      overview,
      internalAssets: usePatrimonyAssetsStore.getState().assets,
      accounts: fin.accounts,
      receivables: [],
      payables: [],
      deposits: fin.deposits,
    });
    const reportHtml = renderToStaticMarkup(
      React.createElement(PatrimonyOfficialReportModal, {
        open: true,
        onClose: () => {},
        overview,
        balanceSheet,
        internalAssets: usePatrimonyAssetsStore.getState().assets,
        actorName: 'Administrador',
        canViewCosts: true,
        canViewFinance: true,
      })
    );
    expect(reportHtml).toContain('Laudo Oficial de Inventário Patrimonial');
    expect(reportHtml).toContain('Valor Segurado (Reposição)');
    expect(reportHtml).toContain('Síntese Contábil do Patrimônio Líquido');

    setActiveRole('operacao');
    const balanceRestrictedHtml = renderToStaticMarkup(
      React.createElement(PatrimonyView, {
        actorName: 'Operação',
        onOpenReports: () => {},
        onNotify: () => {},
        initialTab: 'Balanço patrimonial',
      })
    );
    expect(balanceRestrictedHtml).toContain('Acesso restrito ao Balanço Patrimonial');
  });

  it('busca global (Ctrl+K) e Assistente Offline reconhecem bens internos de Patrimônio', () => {
    const asset = usePatrimonyAssetsStore.getState().saveAsset({
      nome: 'Notebook Dell Latitude',
      categoria: 'informatica',
      numeroSerie: 'DL-445566',
      localizacao: 'Escritório Central',
      responsavel: 'Erasmo',
      dataCompra: '2026-01-15',
      notaFiscal: 'NF-9876',
      valorCompraCents: 450000,
      vidaUtilMeses: 36,
      saldoFinanciadoCents: 0,
      garantiaAte: null,
      seguroApolice: '',
      seguroVencimento: null,
      status: 'ativo',
      valorVendaCents: 0,
      observacao: '',
    });
    expect(asset.demonstracao).toBe(false);

    const allowed = new Set<NavRouteId>(NAV_ITEMS.map((i) => i.id));
    const byCode = runGlobalSearch({
      query: asset.codigo,
      allowedRoutes: allowed,
      navItems: NAV_ITEMS,
      customers: [],
      rentals: [],
      quotes: [],
      products: [],
      kits: [],
      internalAssets: [asset],
    });
    const hit = byCode.find((r) => r.id === `bem-${asset.id}`);
    expect(hit).toBeDefined();
    expect(hit?.route).toBe('patrimonio');
    expect(hit?.badge).toBe('Bem interno');

    const byNf = runGlobalSearch({
      query: 'NF-9876',
      allowedRoutes: allowed,
      navItems: NAV_ITEMS,
      customers: [],
      rentals: [],
      quotes: [],
      products: [],
      kits: [],
      internalAssets: [asset],
    });
    expect(byNf.some((r) => r.id === `bem-${asset.id}`)).toBe(true);

    const withoutPerm = runGlobalSearch({
      query: asset.codigo,
      allowedRoutes: new Set<NavRouteId>(['painel']),
      navItems: NAV_ITEMS,
      customers: [],
      rentals: [],
      quotes: [],
      products: [],
      kits: [],
      internalAssets: [asset],
    });
    expect(withoutPerm.some((r) => r.id === `bem-${asset.id}`)).toBe(false);

    const ans = answerOfflineQuestion(
      'Como está meu patrimônio hoje?',
      {
        rentals: [],
        quotes: [],
        products: useCatalogStore.getState().items,
        customers: [],
        internalAssets: [asset],
      },
      '2026-12-30'
    );
    expect(ans.suggestedRoute).toBe('patrimonio');
    expect(ans.headline).toContain('1 bem(ns) interno(s) ativo(s)');
  });
});
