import { todayLocal, parseLocalDateToUtcMs } from '../../shared/utils/dates';
import { formatBRL, multiplyCents, roundHalfUp, type Cents } from '../../shared/utils/money';
import type { CatalogCategory, CatalogItem, ProductUnit } from '../catalogo/types';
import type { MaintenanceOrder } from '../estoque/types';
import { computeAccountBalanceCents } from '../financeiro/financeCalculations';
import type {
  ComputedPayable,
  ComputedReceivable,
  DepositRecord,
  FinancialAccount,
} from '../financeiro/types';
import type { RentalContract } from '../locacao/types';
import {
  computeInternalAssetDepreciation,
  type InternalPatrimonyAsset,
} from './internalAssetsStore';

export interface PatrimonyProductRow {
  id: string;
  codigo: string;
  nome: string;
  categoriaId: string;
  categoriaNome: string;
  estoqueTotal: number;
  costUnitCents: Cents;
  costTotalCents: Cents;
  replacementUnitCents: Cents;
  replacementTotalCents: Cents;
  revenueCents: Cents;
  maintenanceCostCents: Cents;
  roiPct: number;
  paybackPct: number;
  isPaidOff: boolean;
  dataCompra: string | null;
  ageMonths: number;
  depreciatedTotalCents: Cents;
  lastRentedDate: string | null;
  daysIdle: number | null;
  isIdleAlert: boolean;
  unitsCount: number;
  damagedUnitsCount: number;
}

export interface PatrimonyTaggedUnit {
  productId: string;
  productCode: string;
  productName: string;
  categoryId: string;
  categoryName: string;
  replacementCents: Cents;
  dataCompra: string | null;
  activeContractNumber: string | null;
  activeCustomerName: string | null;
  productRentalsCount: number;
  unit: ProductUnit;
}

export interface PatrimonyDamageEntry {
  id: string;
  origem: 'Locação' | 'Manutenção / Descarte' | 'Peça etiquetada';
  referencia: string;
  produtoId: string;
  produtoNome: string;
  clienteOuResponsavel: string;
  quantidade: number;
  custoOuPerdaCents: Cents;
  cobradoCents: Cents;
  statusLabel: string;
  orderId?: string;
  orderStatus?: MaintenanceOrder['status'];
  unitId?: string;
  unitStatus?: ProductUnit['status'];
}

export interface PatrimonyOverview {
  totalPurchaseCostCents: Cents;
  totalDepreciatedCostCents: Cents;
  totalReplacementCents: Cents;
  totalQuantity: number;
  totalRevenueCents: Cents;
  overallRoiPct: number;
  paidOffCount: number;
  idleAlertCount: number;
  unitCounts: {
    total: number;
    disponivel: number;
    em_locacao: number;
    manutencao: number;
    baixa: number;
  };
  productRows: PatrimonyProductRow[];
  taggedUnits: PatrimonyTaggedUnit[];
  damageEntries: PatrimonyDamageEntry[];
  totalDamageLossCents: Cents;
  totalDamageChargedCents: Cents;
}

const USEFUL_LIFE_MONTHS = 36;
const MAX_DEPRECIATION_RATIO = 0.85;

function diffDaysLocal(fromIso: string, toIso: string): number {
  const fromMs = parseLocalDateToUtcMs(fromIso);
  const toMs = parseLocalDateToUtcMs(toIso);
  return Math.max(0, Math.round((toMs - fromMs) / 86_400_000));
}

export function computePatrimonyOverview(
  products: CatalogItem[],
  categories: CatalogCategory[],
  rentals: RentalContract[],
  maintenanceOrders: MaintenanceOrder[],
  referenceTodayIso: string = todayLocal()
): PatrimonyOverview {
  const categoryNameById = new Map(categories.map((c) => [c.id, c.nome]));
  const activeProducts = products.filter((p) => !p.excluidoEm && p.tipo !== 'servico');
  const activeRentals = rentals.filter((r) => r.status !== 'cancelada');

  let totalPurchaseCostCents = 0;
  let totalDepreciatedCostCents = 0;
  let totalReplacementCents = 0;
  let totalQuantity = 0;
  let totalRevenueCents = 0;
  let totalInvestedWithMaintCents = 0;
  let paidOffCount = 0;
  let idleAlertCount = 0;

  const taggedUnits: PatrimonyTaggedUnit[] = [];
  const unitCounts = {
    total: 0,
    disponivel: 0,
    em_locacao: 0,
    manutencao: 0,
    baixa: 0,
  };

  const damageEntries: PatrimonyDamageEntry[] = [];
  let totalDamageLossCents = 0;
  let totalDamageChargedCents = 0;

  const productRows: PatrimonyProductRow[] = activeProducts.map((p) => {
    const qty = Math.max(0, p.estoqueTotal);
    const costTotalCents = multiplyCents(p.custoCompraCents, qty);
    const replacementTotalCents = multiplyCents(p.valorReposicaoCents, qty);
    const maintCost = maintenanceOrders
      .filter((m) => m.productId === p.id)
      .reduce((sum, m) => sum + Math.max(0, m.custoCents), 0);

    let revenueCents = 0;
    let productRentalsCount = 0;
    let lastRentedDate: string | null = null;
    let firstActiveContract: RentalContract | null = null;

    for (const r of activeRentals) {
      const matchingLines = r.itens.filter((i) => i.productId === p.id);
      if (matchingLines.length === 0) continue;

      productRentalsCount += 1;
      for (const line of matchingLines) {
        revenueCents += multiplyCents(line.valorUnitarioCents, line.quantidade);
      }

      const eventRef = r.dataEvento || r.dataRetirada;
      if (eventRef && (!lastRentedDate || eventRef > lastRentedDate)) {
        lastRentedDate = eventRef;
      }

      if (!firstActiveContract && (r.status === 'na_rua' || r.status === 'confirmada')) {
        firstActiveContract = r;
      }
    }

    const baseCostForRoi =
      multiplyCents(p.custoCompraCents || p.valorReposicaoCents, qty) + maintCost;
    const roiPct =
      baseCostForRoi > 0
        ? roundHalfUp(((revenueCents - baseCostForRoi) * 100) / baseCostForRoi)
        : 0;
    const paybackPct =
      costTotalCents > 0 ? roundHalfUp((revenueCents * 100) / costTotalCents) : 0;
    const isPaidOff = costTotalCents > 0 && revenueCents >= costTotalCents;
    if (isPaidOff) paidOffCount += 1;

    const ageDays = p.dataCompra ? diffDaysLocal(p.dataCompra, referenceTodayIso) : 0;
    const ageMonths = p.dataCompra ? Math.floor(ageDays / 30) : 0;
    const depRatio =
      p.dataCompra && ageMonths > 0
        ? Math.min(MAX_DEPRECIATION_RATIO, ageMonths / USEFUL_LIFE_MONTHS)
        : 0;
    const depreciatedTotalCents = Math.max(
      0,
      roundHalfUp(costTotalCents * (1 - depRatio))
    );

    const daysIdle = lastRentedDate
      ? diffDaysLocal(lastRentedDate, referenceTodayIso)
      : p.dataCompra
      ? diffDaysLocal(p.dataCompra, referenceTodayIso)
      : null;
    const isIdleAlert = Boolean(qty > 0 && daysIdle !== null && daysIdle >= 90);
    if (isIdleAlert) idleAlertCount += 1;

    totalPurchaseCostCents += costTotalCents;
    totalDepreciatedCostCents += depreciatedTotalCents;
    totalReplacementCents += replacementTotalCents;
    totalQuantity += qty;
    totalRevenueCents += revenueCents;
    totalInvestedWithMaintCents += baseCostForRoi;

    const categoryName = categoryNameById.get(p.categoriaId) ?? 'Geral';
    let damagedUnitsCount = 0;

    for (const unit of p.unidades) {
      unitCounts.total += 1;
      unitCounts[unit.status] += 1;
      if (unit.status === 'manutencao' || unit.status === 'baixa' || unit.avariasCount > 0) {
        damagedUnitsCount += 1;
      }
      taggedUnits.push({
        productId: p.id,
        productCode: p.codigo,
        productName: p.nome,
        categoryId: p.categoriaId,
        categoryName,
        replacementCents: p.valorReposicaoCents,
        dataCompra: p.dataCompra,
        activeContractNumber:
          unit.status === 'em_locacao' && firstActiveContract ? firstActiveContract.numero : null,
        activeCustomerName:
          unit.status === 'em_locacao' && firstActiveContract
            ? firstActiveContract.clienteNome
            : null,
        productRentalsCount,
        unit,
      });

      if (unit.status === 'manutencao' || unit.status === 'baixa') {
        damageEntries.push({
          id: `unit-dmg-${unit.id}`,
          origem: 'Peça etiquetada',
          referencia: unit.numeroPatrimonio,
          produtoId: p.id,
          produtoNome: `${p.codigo} · ${p.nome}`,
          clienteOuResponsavel: unit.observacao || 'Controle patrimonial',
          quantidade: 1,
          custoOuPerdaCents: unit.status === 'baixa' ? p.valorReposicaoCents : 0,
          cobradoCents: 0,
          statusLabel: unit.status === 'baixa' ? 'Baixa definitiva' : 'Em manutenção',
          unitId: unit.id,
          unitStatus: unit.status,
        });
      }
    }

    return {
      id: p.id,
      codigo: p.codigo,
      nome: p.nome,
      categoriaId: p.categoriaId,
      categoriaNome: categoryName,
      estoqueTotal: qty,
      costUnitCents: p.custoCompraCents,
      costTotalCents,
      replacementUnitCents: p.valorReposicaoCents,
      replacementTotalCents,
      revenueCents,
      maintenanceCostCents: maintCost,
      roiPct,
      paybackPct,
      isPaidOff,
      dataCompra: p.dataCompra,
      ageMonths,
      depreciatedTotalCents,
      lastRentedDate,
      daysIdle,
      isIdleAlert,
      unitsCount: p.unidades.length,
      damagedUnitsCount,
    };
  });

  for (const r of rentals) {
    for (const item of r.itens) {
      const damagedQty = Math.max(0, item.returnedBrokenQty) + Math.max(0, item.returnedLostQty);
      if (damagedQty <= 0) continue;
      const estimatedLossCents = multiplyCents(item.valorReposicaoCents, damagedQty);
      totalDamageLossCents += estimatedLossCents;
      damageEntries.push({
        id: `ret-dmg-${r.id}-${item.id}`,
        origem: 'Locação',
        referencia: r.numero,
        produtoId: item.productId,
        produtoNome: item.nome,
        clienteOuResponsavel: r.clienteNome,
        quantidade: damagedQty,
        custoOuPerdaCents: estimatedLossCents,
        cobradoCents: r.cobrancaDanosCents,
        statusLabel:
          item.returnedLostQty > 0
            ? `${item.returnedBrokenQty} quebr. · ${item.returnedLostQty} perd.`
            : `${item.returnedBrokenQty} quebrado(s)`,
      });
    }
    if (r.cobrancaDanosCents > 0) {
      totalDamageChargedCents += r.cobrancaDanosCents;
    }
  }

  for (const m of maintenanceOrders) {
    if (m.tipo !== 'conserto' && m.tipo !== 'descarte') continue;
    totalDamageLossCents += Math.max(0, m.custoCents);
    damageEntries.push({
      id: `os-dmg-${m.id}`,
      origem: 'Manutenção / Descarte',
      referencia: m.codigo,
      produtoId: m.productId,
      produtoNome: m.produtoNome,
      clienteOuResponsavel: m.responsavel || 'Equipe interna',
      quantidade: m.quantidade,
      custoOuPerdaCents: Math.max(0, m.custoCents),
      cobradoCents: 0,
      statusLabel:
        m.tipo === 'descarte'
          ? 'Descarte patrimonial'
          : m.status === 'concluida'
          ? 'Conserto concluído'
          : 'Conserto pendente',
      orderId: m.id,
      orderStatus: m.status,
    });
  }

  productRows.sort((a, b) => b.replacementTotalCents - a.replacementTotalCents);
  taggedUnits.sort((a, b) => a.unit.numeroPatrimonio.localeCompare(b.unit.numeroPatrimonio));

  const overallRoiPct =
    totalInvestedWithMaintCents > 0
      ? roundHalfUp(((totalRevenueCents - totalInvestedWithMaintCents) * 100) / totalInvestedWithMaintCents)
      : 0;

  return {
    totalPurchaseCostCents,
    totalDepreciatedCostCents,
    totalReplacementCents,
    totalQuantity,
    totalRevenueCents,
    overallRoiPct,
    paidOffCount,
    idleAlertCount,
    unitCounts,
    productRows,
    taggedUnits,
    damageEntries,
    totalDamageLossCents,
    totalDamageChargedCents,
  };
}

export function buildPatrimonySpreadsheetData(
  rows: PatrimonyProductRow[],
  canViewCosts: boolean
): { columns: string[]; rows: Array<Array<string | number>> } {
  const columns = canViewCosts
    ? [
        'Código',
        'Produto',
        'Categoria',
        'Quantidade',
        'Data Compra',
        'Idade (meses)',
        'Custo Total',
        'Valor Depreciado',
        'Reposição Total',
        'Receita Locação',
        'Payback (%)',
        'ROI (%)',
        'Dias Parado',
        'Peças Etiquetadas',
      ]
    : [
        'Código',
        'Produto',
        'Categoria',
        'Quantidade',
        'Reposição Total',
        'Dias Parado',
        'Peças Etiquetadas',
      ];

  const dataRows = rows.map((row) =>
    canViewCosts
      ? [
          row.codigo,
          row.nome,
          row.categoriaNome,
          row.estoqueTotal,
          row.dataCompra || '-',
          row.ageMonths,
          formatBRL(row.costTotalCents),
          formatBRL(row.depreciatedTotalCents),
          formatBRL(row.replacementTotalCents),
          formatBRL(row.revenueCents),
          `${row.paybackPct}%`,
          `${row.roiPct}%`,
          row.daysIdle !== null ? row.daysIdle : '-',
          row.unitsCount,
        ]
      : [
          row.codigo,
          row.nome,
          row.categoriaNome,
          row.estoqueTotal,
          formatBRL(row.replacementTotalCents),
          row.daysIdle !== null ? row.daysIdle : '-',
          row.unitsCount,
        ]
  );

  return { columns, rows: dataRows };
}

export interface PatrimonyExpiringAlert {
  assetId: string;
  assetCode: string;
  assetName: string;
  kind: 'seguro' | 'garantia';
  dueDate: string;
  daysRemaining: number;
}

export interface EnterpriseBalanceSheet {
  // Bens (Ativo Imobilizado)
  rentalInventoryCostCents: Cents;
  rentalInventoryDepreciatedCents: Cents;
  rentalInventoryReplacementCents: Cents;
  internalAssetsActiveCount: number;
  internalAssetsPurchaseCents: Cents;
  internalAssetsDepreciatedCents: Cents;
  internalAssetsSoldRevenueCents: Cents;
  totalGoodsPurchaseCents: Cents;
  totalGoodsCurrentCents: Cents;

  // Direitos (Caixa + A Receber)
  cashAndBankCents: Cents;
  receivablesOpenCents: Cents;
  totalRightsCents: Cents;

  // Obrigações (A Pagar + Financiamentos + Cauções custodiadas)
  payablesOpenCents: Cents;
  internalAssetsFinancedDebtCents: Cents;
  retainedDepositsCents: Cents;
  totalObligationsCents: Cents;

  // Patrimônio Líquido e Liquidez
  netWorthCents: Cents;
  quickLiquidityCents: Cents;
  debtToGoodsPct: number;

  // Alertas de seguros e garantias (vencidos ou até 30 dias)
  expiringAlerts: PatrimonyExpiringAlert[];
}

export function computeEnterpriseBalanceSheet(input: {
  overview: PatrimonyOverview;
  internalAssets: InternalPatrimonyAsset[];
  accounts: FinancialAccount[];
  receivables: ComputedReceivable[];
  payables: ComputedPayable[];
  deposits: DepositRecord[];
  referenceTodayIso?: string;
}): EnterpriseBalanceSheet {
  const todayIso = input.referenceTodayIso ?? todayLocal();
  const todayMs = parseLocalDateToUtcMs(todayIso);

  const activeInternal = input.internalAssets.filter(
    (a) => a.status === 'ativo' || a.status === 'manutencao'
  );
  const soldInternal = input.internalAssets.filter((a) => a.status === 'vendido');

  let internalAssetsPurchaseCents = 0;
  let internalAssetsDepreciatedCents = 0;
  let internalAssetsFinancedDebtCents = 0;
  const expiringAlerts: PatrimonyExpiringAlert[] = [];

  for (const asset of activeInternal) {
    internalAssetsPurchaseCents += Math.max(0, asset.valorCompraCents);
    internalAssetsDepreciatedCents += computeInternalAssetDepreciation(asset, todayIso).depreciatedCents;
    internalAssetsFinancedDebtCents += Math.max(0, asset.saldoFinanciadoCents);

    if (asset.seguroVencimento) {
      const days = Math.round((parseLocalDateToUtcMs(asset.seguroVencimento) - todayMs) / 86_400_000);
      if (days <= 30) {
        expiringAlerts.push({
          assetId: asset.id,
          assetCode: asset.codigo,
          assetName: asset.nome,
          kind: 'seguro',
          dueDate: asset.seguroVencimento,
          daysRemaining: days,
        });
      }
    }
    if (asset.garantiaAte) {
      const days = Math.round((parseLocalDateToUtcMs(asset.garantiaAte) - todayMs) / 86_400_000);
      if (days <= 30) {
        expiringAlerts.push({
          assetId: asset.id,
          assetCode: asset.codigo,
          assetName: asset.nome,
          kind: 'garantia',
          dueDate: asset.garantiaAte,
          daysRemaining: days,
        });
      }
    }
  }

  expiringAlerts.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const internalAssetsSoldRevenueCents = soldInternal.reduce(
    (s, a) => s + Math.max(0, a.valorVendaCents),
    0
  );

  const cashAndBankCents = input.accounts
    .filter((a) => a.ativo)
    .reduce(
      (sum, acc) => sum + computeAccountBalanceCents(acc, input.receivables, input.payables),
      0
    );

  const receivablesOpenCents = input.receivables
    .filter((r) => r.status !== 'pago' && r.status !== 'estornado')
    .reduce((sum, r) => sum + Math.max(0, r.saldoAbertoCents), 0);

  const payablesOpenCents = input.payables
    .filter((p) => p.status !== 'pago' && p.status !== 'estornado')
    .reduce((sum, p) => sum + Math.max(0, p.saldoAbertoCents), 0);

  const retainedDepositsCents = input.deposits
    .filter((d) => d.status === 'retido')
    .reduce((sum, d) => sum + Math.max(0, d.valorCents - d.valorDevolvidoCents), 0);

  const rentalInventoryCostCents = input.overview.totalPurchaseCostCents;
  const rentalInventoryDepreciatedCents = input.overview.totalDepreciatedCostCents;
  const rentalInventoryReplacementCents = input.overview.totalReplacementCents;

  const totalGoodsPurchaseCents = rentalInventoryCostCents + internalAssetsPurchaseCents;
  const totalGoodsCurrentCents = rentalInventoryDepreciatedCents + internalAssetsDepreciatedCents;
  const totalRightsCents = cashAndBankCents + receivablesOpenCents;
  const totalObligationsCents =
    payablesOpenCents + internalAssetsFinancedDebtCents + retainedDepositsCents;

  const netWorthCents = totalGoodsCurrentCents + totalRightsCents - totalObligationsCents;
  const quickLiquidityCents = cashAndBankCents + receivablesOpenCents - payablesOpenCents;
  const debtToGoodsPct =
    totalGoodsCurrentCents > 0
      ? roundHalfUp((totalObligationsCents * 100) / totalGoodsCurrentCents)
      : 0;

  return {
    rentalInventoryCostCents,
    rentalInventoryDepreciatedCents,
    rentalInventoryReplacementCents,
    internalAssetsActiveCount: activeInternal.length,
    internalAssetsPurchaseCents,
    internalAssetsDepreciatedCents,
    internalAssetsSoldRevenueCents,
    totalGoodsPurchaseCents,
    totalGoodsCurrentCents,
    cashAndBankCents,
    receivablesOpenCents,
    totalRightsCents,
    payablesOpenCents,
    internalAssetsFinancedDebtCents,
    retainedDepositsCents,
    totalObligationsCents,
    netWorthCents,
    quickLiquidityCents,
    debtToGoodsPct,
    expiringAlerts,
  };
}

