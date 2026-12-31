import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckSquare,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  Landmark,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  ScanBarcode,
  Search,
  Square,
  Trash2,
  Wrench,
} from 'lucide-react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { requestConfirmDelete } from '../../components/ui/ConfirmDialog';
import { UiButton, UiCard, UiStatusTag, UiTabs } from '../../shared/ui';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import { formatDateBR, todayLocal } from '../../shared/utils/dates';
import { formatBRL } from '../../shared/utils/money';
import {
  exportCurrentViewAsPdf,
  formatPdfExportFeedback,
  printCurrentViewWithTitle,
  type AppPrintPageMode,
} from '../../shared/utils/printDocument';
import { useAccessStore } from '../acesso/accessStore';
import { hasSensitivePermission } from '../acesso/permissions';
import { useCatalogStore } from '../catalogo/catalogStore';
import type { ProductUnit } from '../catalogo/types';
import { useStockStore } from '../estoque/stockStore';
import {
  buildAllPayables,
  buildAllReceivables,
  useFinanceStore,
} from '../financeiro/financeStore';
import { useAdvancedRentalsStore } from '../locacao/advanced/advancedStore';
import { useRentalsStore } from '../locacao/rentalsStore';
import { usePdvStore } from '../pdv/pdvStore';
import {
  buildCsvContent,
  buildMinimalXlsxBytes,
  triggerFileDownload,
} from '../relatorios/exportHelpers';
import { usePatrimonyAssetsStore } from './internalAssetsStore';
import {
  PatrimonyBalanceTab,
  PatrimonyOfficialReportModal,
} from './PatrimonyBalanceAndReportModal';
import { PatrimonyInternalAssetsTab } from './PatrimonyInternalAssetsTab';
import {
  computeEnterpriseBalanceSheet,
  computePatrimonyOverview,
  buildPatrimonySpreadsheetData,
  type PatrimonyTaggedUnit,
} from './patrimonyEngine';
import {
  RegisterDamageModal,
  UNIT_STATUS_META,
  UnitDetailModal,
  UnitQrCodeSvg,
} from './PatrimonyModals';

export type PatrimonyTabId =
  | 'Resumo patrimonial'
  | 'Balanço patrimonial'
  | 'Etiquetas e peças'
  | 'Bens internos'
  | 'Avarias e baixas';

const PATRIMONY_TABS: PatrimonyTabId[] = [
  'Resumo patrimonial',
  'Balanço patrimonial',
  'Etiquetas e peças',
  'Bens internos',
  'Avarias e baixas',
];

type SummaryPresetFilter = 'todos' | 'pagos' | 'parados' | 'avarias';
type LabelPrintFormat = 'a4-3col' | 'a4-4col' | 'thermal-80mm';

export const PatrimonyView: React.FC<{
  actorName: string;
  onOpenReports: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
  initialTab?: PatrimonyTabId;
  internalAssets?: import('./internalAssetsStore').InternalPatrimonyAsset[];
}> = ({
  actorName,
  onOpenReports,
  onNotify,
  initialTab = 'Resumo patrimonial',
  internalAssets: internalAssetsProp,
}) => {
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('todas');
  const [summaryPreset, setSummaryPreset] = useState<SummaryPresetFilter>('todos');
  const [unitStatusFilter, setUnitStatusFilter] = useState<'todos' | ProductUnit['status']>('todos');
  const [unitProductFilter, setUnitProductFilter] = useState('todos');
  const [genProductId, setGenProductId] = useState('');
  const [genQuantity, setGenQuantity] = useState(5);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [labelFormat, setLabelFormat] = useState<LabelPrintFormat>('a4-3col');
  const [showReplacementOnLabel, setShowReplacementOnLabel] = useState(false);

  // Bipagem e conferência patrimonial
  const [scanInput, setScanInput] = useState('');
  const [auditMode, setAuditMode] = useState(false);
  const [openModalOnScan, setOpenModalOnScan] = useState(true);
  const [sessionScannedIds, setSessionScannedIds] = useState<string[]>([]);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  // Modais
  const [detailUnitRef, setDetailUnitRef] = useState<{
    productId: string;
    unitId: string;
  } | null>(null);
  const [damageModalState, setDamageModalState] = useState<{
    open: boolean;
    productId?: string;
    unitId?: string;
    type?: 'conserto' | 'descarte';
  }>({ open: false });

  const [exportingPdf, setExportingPdf] = useState(false);

  const items = useCatalogStore((s) => s.items);
  const categories = useCatalogStore((s) => s.categories);
  const generateUnitsForProduct = useCatalogStore((s) => s.generateUnitsForProduct);
  const updateUnitStatus = useCatalogStore((s) => s.updateUnitStatus);
  const updateUnitNote = useCatalogStore((s) => s.updateUnitNote);
  const registerUnitAuditScan = useCatalogStore((s) => s.registerUnitAuditScan);
  const removeUnit = useCatalogStore((s) => s.removeUnit);
  const adjustStock = useCatalogStore((s) => s.adjustStock);

  const rentals = useRentalsStore((s) => s.rentals);
  const addendums = useAdvancedRentalsStore((s) => s.addendums);
  const sales = usePdvStore((s) => s.sales);
  const accounts = useFinanceStore((s) => s.accounts);
  const manualReceivables = useFinanceStore((s) => s.manualReceivables);
  const linkedOverrides = useFinanceStore((s) => s.linkedOverrides);
  const payables = useFinanceStore((s) => s.payables);
  const deposits = useFinanceStore((s) => s.deposits);
  const storeInternalAssets = usePatrimonyAssetsStore((s) => s.assets);
  const internalAssets = internalAssetsProp ?? storeInternalAssets;

  const maintenanceOrders = useStockStore((s) => s.maintenanceOrders);
  const sendToMaintenance = useStockStore((s) => s.sendToMaintenance);
  const releaseMaintenanceOrder = useStockStore((s) => s.releaseMaintenanceOrder);

  const company = useAccessStore((s) => s.company);
  const rentalRules = useAccessStore((s) => s.rentalRules);
  const printHeader = useAccessStore((s) => s.printHeader);
  const printFooter = useAccessStore((s) => s.printFooter);
  const logAudit = useAccessStore((s) => s.logAudit);

  const canViewCosts = hasSensitivePermission('verCustosELucro');
  const canViewFinance = hasSensitivePermission('verFinanceiro');
  const companyDisplayName = resolveCompanyDisplayName(company.nomeFantasia);
  const safeLogoUrl = getSafeCompanyLogoUrl(company.logoDataUrl);
  const todayIso = todayLocal();

  const activePhysicalProducts = useMemo(
    () => items.filter((i) => !i.excluidoEm && i.tipo !== 'servico'),
    [items]
  );

  const selectedGenProductId =
    genProductId && activePhysicalProducts.some((p) => p.id === genProductId)
      ? genProductId
      : activePhysicalProducts[0]?.id ?? '';

  const overview = useMemo(
    () => computePatrimonyOverview(items, categories, rentals, maintenanceOrders, todayIso),
    [items, categories, rentals, maintenanceOrders, todayIso]
  );

  const computedReceivables = useMemo(
    () =>
      buildAllReceivables({
        rentals,
        addendums,
        sales,
        manualReceivables,
        linkedOverrides,
        rentalRules,
        todayIso,
      }),
    [rentals, addendums, sales, manualReceivables, linkedOverrides, rentalRules, todayIso]
  );

  const computedPayables = useMemo(
    () => buildAllPayables(payables, todayIso),
    [payables, todayIso]
  );

  const balanceSheet = useMemo(
    () =>
      computeEnterpriseBalanceSheet({
        overview,
        internalAssets,
        accounts,
        receivables: computedReceivables,
        payables: computedPayables,
        deposits,
        referenceTodayIso: todayIso,
      }),
    [
      overview,
      internalAssets,
      accounts,
      computedReceivables,
      computedPayables,
      deposits,
      todayIso,
    ]
  );

  const rootCategories = useMemo(
    () => categories.filter((c) => !c.paiId),
    [categories]
  );

  const filteredProductRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return overview.productRows.filter((row) => {
      if (categoryFilter !== 'todas' && row.categoriaId !== categoryFilter) return false;
      if (summaryPreset === 'pagos' && !row.isPaidOff) return false;
      if (summaryPreset === 'parados' && !row.isIdleAlert) return false;
      if (summaryPreset === 'avarias' && row.damagedUnitsCount === 0 && row.maintenanceCostCents === 0) {
        return false;
      }
      if (!q) return true;
      return (
        row.nome.toLowerCase().includes(q) ||
        row.codigo.toLowerCase().includes(q) ||
        row.categoriaNome.toLowerCase().includes(q)
      );
    });
  }, [overview.productRows, categoryFilter, summaryPreset, searchQuery]);

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return overview.taggedUnits.filter((entry) => {
      if (unitStatusFilter !== 'todos' && entry.unit.status !== unitStatusFilter) return false;
      if (unitProductFilter !== 'todos' && entry.productId !== unitProductFilter) return false;
      if (!q) return true;
      return (
        entry.unit.numeroPatrimonio.toLowerCase().includes(q) ||
        entry.unit.codigoBarras.toLowerCase().includes(q) ||
        entry.productCode.toLowerCase().includes(q) ||
        entry.productName.toLowerCase().includes(q)
      );
    });
  }, [overview.taggedUnits, unitStatusFilter, unitProductFilter, searchQuery]);

  const filteredDamages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return overview.damageEntries;
    return overview.damageEntries.filter(
      (d) =>
        d.produtoNome.toLowerCase().includes(q) ||
        d.referencia.toLowerCase().includes(q) ||
        d.clienteOuResponsavel.toLowerCase().includes(q)
    );
  }, [overview.damageEntries, searchQuery]);

  const detailUnitEntry: PatrimonyTaggedUnit | null = useMemo(() => {
    if (!detailUnitRef) return null;
    return (
      overview.taggedUnits.find(
        (u) => u.productId === detailUnitRef.productId && u.unit.id === detailUnitRef.unitId
      ) ?? null
    );
  }, [detailUnitRef, overview.taggedUnits]);

  const selectedVisibleCount = useMemo(() => {
    if (selectedUnitIds.length === 0) return 0;
    const setIds = new Set(selectedUnitIds);
    return filteredUnits.filter((u) => setIds.has(u.unit.id)).length;
  }, [filteredUnits, selectedUnitIds]);

  const selectedSet = useMemo(() => new Set(selectedUnitIds), [selectedUnitIds]);
  const hasActiveSelection = selectedVisibleCount > 0;

  const auditTotals = useMemo(() => {
    const expectedUnits = overview.taggedUnits.filter((u) => u.unit.status !== 'baixa');
    const scannedSet = new Set(sessionScannedIds);
    const scannedCount = expectedUnits.filter((u) => scannedSet.has(u.unit.id)).length;
    const missingUnits = expectedUnits.filter((u) => !scannedSet.has(u.unit.id));
    return {
      totalExpected: expectedUnits.length,
      scannedCount,
      missingCount: missingUnits.length,
      missingPreview: missingUnits.slice(0, 5),
    };
  }, [overview.taggedUnits, sessionScannedIds]);

  const toggleUnitSelection = (unitId: string) => {
    setSelectedUnitIds((prev) =>
      prev.includes(unitId) ? prev.filter((id) => id !== unitId) : [...prev, unitId]
    );
  };

  const selectAllFilteredUnits = () => {
    setSelectedUnitIds(filteredUnits.map((u) => u.unit.id));
  };

  const clearUnitSelection = () => {
    setSelectedUnitIds([]);
  };

  const handleGenerateBatchUnits = () => {
    if (!selectedGenProductId) {
      onNotify('Cadastre ou selecione um produto físico para gerar etiquetas.', 'warning');
      return;
    }
    const safeQty = Math.max(1, Math.min(50, Math.round(genQuantity || 1)));
    const created = generateUnitsForProduct(selectedGenProductId, safeQty);
    const prod = activePhysicalProducts.find((p) => p.id === selectedGenProductId);
    if (created.length > 0) {
      setSelectedUnitIds(created.map((u) => u.id));
      logAudit(
        'Patrimônio',
        'Gerou etiquetas patrimoniais',
        `${created.length} peça(s) para ${prod?.codigo ?? selectedGenProductId} por ${actorName}`
      );
      onNotify(
        `${created.length} etiqueta(s) gerada(s) e selecionada(s) para impressão!`,
        'success'
      );
    }
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) return;
    const result = registerUnitAuditScan(code, actorName);
    if (!result.found || !result.product || !result.unit) {
      onNotify(`Nenhuma etiqueta encontrada para "${code}".`, 'warning');
      return;
    }
    setSessionScannedIds((prev) =>
      prev.includes(result.unit!.id) ? prev : [result.unit!.id, ...prev]
    );
    logAudit(
      'Patrimônio',
      'Bipou etiqueta patrimonial',
      `${result.unit.numeroPatrimonio} (${result.product.nome}) por ${actorName}`
    );
    onNotify(
      `Conferida: ${result.unit.numeroPatrimonio} · ${result.product.nome}`,
      'success'
    );
    setScanInput('');
    if (openModalOnScan && !auditMode) {
      setDetailUnitRef({ productId: result.product.id, unitId: result.unit.id });
    }
    scanInputRef.current?.focus();
  };

  const resolvePrintConfig = (): { title: string; mode: AppPrintPageMode } => {
    if (activeTab === 'Etiquetas e peças') {
      const count = hasActiveSelection ? selectedVisibleCount : filteredUnits.length;
      return {
        title: `Etiquetas_Patrimoniais_${count}_pecas`,
        mode: labelFormat === 'thermal-80mm' ? 'thermal-80mm' : 'a4-portrait',
      };
    }
    if (activeTab === 'Balanço patrimonial') {
      return { title: 'Balanco_Patrimonial_Empresa', mode: 'a4-portrait' };
    }
    if (activeTab === 'Bens internos') {
      return { title: 'Patrimonio_Bens_Internos', mode: 'a4-portrait' };
    }
    if (activeTab === 'Avarias e baixas') {
      return { title: 'Patrimonio_Avarias_e_Baixas', mode: 'a4-portrait' };
    }
    return { title: 'Inventario_Patrimonial_Acervo', mode: 'a4-portrait' };
  };

  const handlePrintActiveTab = () => {
    const cfg = resolvePrintConfig();
    printCurrentViewWithTitle(cfg.title, cfg.mode);
  };

  const handleDownloadPdfActiveTab = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const cfg = resolvePrintConfig();
      const result = await exportCurrentViewAsPdf(cfg.title, cfg.mode);
      const feedback = formatPdfExportFeedback(result);
      if (feedback) {
        onNotify(feedback.message, feedback.tone);
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportSpreadsheet = (format: 'xlsx' | 'csv') => {
    const { columns, rows } = buildPatrimonySpreadsheetData(filteredProductRows, canViewCosts);
    const today = todayLocal();
    if (format === 'csv') {
      const csv = buildCsvContent(columns, rows);
      const filename = `ld-patrimonio-${today}.csv`;
      triggerFileDownload(csv, filename, 'text/csv;charset=utf-8;');
      logAudit('Patrimônio', 'Exportou planilha CSV', `${rows.length} itens por ${actorName}`);
      onNotify(`Planilha CSV "${filename}" baixada com sucesso.`, 'success');
      return;
    }
    const bytes = buildMinimalXlsxBytes('Patrimônio do Acervo', columns, rows);
    const filename = `ld-patrimonio-${today}.xlsx`;
    triggerFileDownload(
      bytes,
      filename,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    logAudit('Patrimônio', 'Exportou planilha Excel', `${rows.length} itens por ${actorName}`);
    onNotify(`Planilha Excel "${filename}" baixada com sucesso.`, 'success');
  };

  const handleRegisterDamageSubmit = (payload: {
    productId: string;
    unitId?: string;
    tipo: 'conserto' | 'descarte';
    quantidade: number;
    custoCents: number;
    responsavel: string;
    observacao: string;
    deductStock: boolean;
  }) => {
    const prod = activePhysicalProducts.find((p) => p.id === payload.productId);
    if (!prod) return;

    const order = sendToMaintenance(
      {
        productId: prod.id,
        produtoNome: prod.nome,
        quantidade: payload.quantidade,
        tipo: payload.tipo,
        responsavel: payload.responsavel,
        prazo: todayLocal(),
        custoCents: payload.custoCents,
        observacao: payload.observacao,
      },
      actorName
    );

    if (payload.unitId) {
      updateUnitStatus(
        prod.id,
        payload.unitId,
        payload.tipo === 'descarte' ? 'baixa' : 'manutencao',
        actorName,
        `${order.codigo}: ${payload.observacao}`
      );
    }

    if (payload.deductStock) {
      try {
        adjustStock(
          prod.id,
          -payload.quantidade,
          `Baixa patrimonial (${order.codigo}): ${payload.observacao}`,
          'perda',
          actorName
        );
      } catch (err) {
        onNotify(
          err instanceof Error
            ? err.message
            : 'Ordem registrada, mas sem permissão para descontar estoque automaticamente.',
          'warning'
        );
      }
    }

    logAudit(
      'Patrimônio',
      payload.tipo === 'descarte' ? 'Registrou baixa patrimonial' : 'Registrou ordem de conserto',
      `${order.codigo} · ${prod.nome} (${payload.quantidade} un.) por ${actorName}`
    );
    onNotify(
      `${order.codigo} registrado para ${prod.nome}!`,
      payload.tipo === 'descarte' ? 'warning' : 'success'
    );
    setDamageModalState({ open: false });
  };

  const labelGridPrintClass =
    labelFormat === 'thermal-80mm'
      ? 'ld-print-labels-thermal'
      : labelFormat === 'a4-4col'
      ? 'ld-print-labels-compact'
      : 'ld-print-labels-grid';

  return (
    <div className="w-full h-full flex flex-col gap-3 p-[1.15rem] min-h-0 overflow-hidden bg-[#F1F5FC] ld-print-expand">
      {/* Cabeçalho exclusivo de impressão / PDF */}
      <div className="ld-print-only border-b-2 border-[#163BB8] pb-2.5 mb-2">
        <div className="flex items-start justify-between gap-4 ld-print-flex-row">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {safeLogoUrl && (
              <img
                src={safeLogoUrl}
                alt={companyDisplayName}
                className="h-10 max-w-[120px] object-contain shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="text-[0.8rem] font-bold text-[#0E1A3B] break-words">
                {companyDisplayName}
              </p>
              {printHeader.trim() && (
                <p className="text-[0.68rem] text-[#163BB8] font-semibold whitespace-pre-line break-words">
                  {printHeader}
                </p>
              )}
            </div>
          </div>
          <div className="shrink-0 text-right ld-print-text-right">
            <p className="text-[0.84rem] font-bold text-[#0E1A3B]">
              Patrimônio · {activeTab}
            </p>
            <p className="text-[0.68rem] text-[#526082] ld-tabular">
              {activeTab === 'Etiquetas e peças' && hasActiveSelection
                ? `${selectedVisibleCount} etiqueta(s) selecionada(s)`
                : `${overview.totalQuantity} unidades físicas · ${overview.unitCounts.total} peças etiquetadas`}
            </p>
          </div>
        </div>
      </div>

      {/* Cabeçalho de tela */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0 ld-no-print">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#E8EEFC] border border-[#C7D4F5] flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5 text-[#163BB8]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[1.2rem] font-bold text-[#0E1A3B] truncate">Patrimônio</h1>
            <p className="text-[0.76rem] text-[#526082] truncate">
              Acervo, depreciação, payback, bipagem de etiquetas QR/EAN-13, consertos e baixas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <UiButton
            size="sm"
            variant="secondary"
            onClick={() => setReportModalOpen(true)}
            title="Gerar Laudo Oficial para Contador e Seguradora"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-[#163BB8]" />
            Laudo Oficial
          </UiButton>
          <UiButton
            size="sm"
            variant="secondary"
            onClick={() => handleExportSpreadsheet('xlsx')}
            title="Exportar inventário patrimonial em Excel"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#15803D]" />
            Excel (.xlsx)
          </UiButton>
          <UiButton
            size="sm"
            variant="outline"
            onClick={() => handleExportSpreadsheet('csv')}
            title="Exportar inventário patrimonial em CSV"
          >
            CSV
          </UiButton>
          <UiButton size="sm" variant="secondary" onClick={onOpenReports}>
            <BarChart3 className="w-3.5 h-3.5 text-[#163BB8]" />
            Relatórios ROI
          </UiButton>
          <UiButton size="sm" variant="outline" onClick={handlePrintActiveTab}>
            <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
            {activeTab === 'Etiquetas e peças' && hasActiveSelection
              ? `Imprimir (${selectedVisibleCount})`
              : 'Imprimir'}
          </UiButton>
          <UiButton
            size="sm"
            variant="gold"
            disabled={exportingPdf}
            onClick={() => void handleDownloadPdfActiveTab()}
          >
            <FileDown className="w-3.5 h-3.5" />
            {exportingPdf
              ? 'Gerando...'
              : activeTab === 'Etiquetas e peças' && hasActiveSelection
              ? `PDF (${selectedVisibleCount})`
              : 'Baixar PDF'}
          </UiButton>
        </div>
      </div>

      {/* KPIs do Patrimônio */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shrink-0 ld-print-grid-2">
        <UiCard className="px-4 py-2.5 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">Patrimônio (a custo)</p>
          <p className="text-[1.1rem] font-extrabold text-[#0E1A3B] ld-tabular">
            {canViewCosts ? formatBRL(overview.totalPurchaseCostCents) : 'Acesso restrito'}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            {canViewCosts
              ? `Depreciado est.: ${formatBRL(overview.totalDepreciatedCostCents)}`
              : `${overview.productRows.length} item(ns) · ${overview.totalQuantity} un.`}
          </p>
        </UiCard>

        <UiCard className="px-4 py-2.5 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">Patrimônio (reposição)</p>
          <p className="text-[1.1rem] font-extrabold text-[#163BB8] ld-tabular">
            {formatBRL(overview.totalReplacementCents)}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            {overview.productRows.length} itens ativos · {overview.totalQuantity} un. físicas
          </p>
        </UiCard>

        <UiCard className="px-4 py-2.5 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">Peças etiquetadas (QR / EAN)</p>
          <p className="text-[1.1rem] font-extrabold text-[#0E1A3B] ld-tabular">
            {overview.unitCounts.total} peça(s)
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            {overview.unitCounts.disponivel} disp. · {overview.unitCounts.em_locacao} loc. ·{' '}
            {overview.unitCounts.manutencao + overview.unitCounts.baixa} manut./baixa
          </p>
        </UiCard>

        <UiCard className="px-4 py-2.5 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">Retorno, Payback e Parados</p>
          <p className="text-[1.1rem] font-extrabold text-[#15803D] ld-tabular">
            {canViewCosts
              ? `${formatBRL(overview.totalRevenueCents)} · ROI ${overview.overallRoiPct}%`
              : `${overview.idleAlertCount} item(ns) parado(s) +90d`}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            {canViewCosts
              ? `${overview.paidOffCount} já se pagaram · ${overview.idleAlertCount} parados +90d`
              : 'Custo e ROI visíveis ao gestor'}
          </p>
        </UiCard>
      </div>

      {/* Abas */}
      <div className="shrink-0 ld-no-print">
        <UiTabs tabs={PATRIMONY_TABS} activeTab={activeTab} onChange={setActiveTab} />
      </div>

      {/* Barra de busca e filtros por aba */}
      {activeTab !== 'Balanço patrimonial' && (
        <div className="flex flex-wrap items-center gap-2 shrink-0 ld-no-print">
          <div className="relative flex-1 min-w-[14rem]">
            <Search className="w-4 h-4 text-[#7C88A8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'Etiquetas e peças'
                  ? 'Buscar por número de patrimônio, EAN-13 ou produto...'
                  : activeTab === 'Bens internos'
                  ? 'Buscar bem interno por código, nome, placa/série, local...'
                  : 'Filtrar produto, código, referência ou ocorrência...'
              }
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#CED8EC] bg-white text-[0.78rem] text-[#0E1A3B] outline-none focus:border-[#163BB8]"
            />
          </div>

          {activeTab === 'Resumo patrimonial' && (
            <>
              <select
                aria-label="Filtrar por categoria"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 rounded-xl border border-[#CED8EC] bg-white px-3 text-[0.76rem] text-[#0E1A3B] outline-none focus:border-[#163BB8]"
              >
                <option value="todas">Todas as categorias</option>
                {rootCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar por indicador patrimonial"
                value={summaryPreset}
                onChange={(e) => setSummaryPreset(e.target.value as SummaryPresetFilter)}
                className="h-9 rounded-xl border border-[#CED8EC] bg-white px-3 text-[0.76rem] text-[#0E1A3B] outline-none focus:border-[#163BB8]"
              >
                <option value="todos">Todos os itens</option>
                {canViewCosts && <option value="pagos">Já se pagaram (Payback ≥ 100%)</option>}
                <option value="parados">Parados há +90 dias</option>
                <option value="avarias">Com manutenção ou avaria</option>
              </select>
            </>
          )}

          {activeTab === 'Etiquetas e peças' && (
            <>
              <select
                aria-label="Filtrar por produto"
                value={unitProductFilter}
                onChange={(e) => setUnitProductFilter(e.target.value)}
                className="h-9 rounded-xl border border-[#CED8EC] bg-white px-3 text-[0.76rem] text-[#0E1A3B] outline-none focus:border-[#163BB8] max-w-[14rem]"
              >
                <option value="todos">Todos os produtos</option>
                {activePhysicalProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo} · {p.nome}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar por status da peça"
                value={unitStatusFilter}
                onChange={(e) =>
                  setUnitStatusFilter(e.target.value as 'todos' | ProductUnit['status'])
                }
                className="h-9 rounded-xl border border-[#CED8EC] bg-white px-3 text-[0.76rem] text-[#0E1A3B] outline-none focus:border-[#163BB8]"
              >
                <option value="todos">Todos os status</option>
                <option value="disponivel">Disponível</option>
                <option value="em_locacao">Em locação</option>
                <option value="manutencao">Manutenção</option>
                <option value="baixa">Baixa</option>
              </select>
            </>
          )}

          {activeTab === 'Avarias e baixas' && (
            <UiButton
              size="sm"
              onClick={() =>
                setDamageModalState({
                  open: true,
                  productId: activePhysicalProducts[0]?.id,
                  type: 'conserto',
                })
              }
            >
              <Plus className="w-3.5 h-3.5" />
              Registrar Conserto / Baixa
            </UiButton>
          )}
        </div>
      )}

      {/* ---------- ABA 1: RESUMO PATRIMONIAL ---------- */}
      {activeTab === 'Resumo patrimonial' && (
        <UiCard className="flex-1 min-h-0 flex flex-col overflow-hidden ld-print-expand">
          <div className="px-4 py-2.5 border-b border-[#DCE3F2] flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-[0.84rem] font-bold text-[#0E1A3B]">
              Inventário patrimonial por item ({filteredProductRows.length})
            </h2>
            <span className="text-[0.68rem] text-[#526082] ld-tabular">
              Payback, depreciação estimada (36 meses) e giro por peça
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-auto ld-print-expand">
            <table className="w-full text-left border-collapse text-[0.74rem]">
              <thead className="sticky top-0 bg-[#F8FAFE] border-b border-[#DCE3F2] text-[0.68rem] text-[#526082] uppercase">
                <tr>
                  <th className="py-2 px-3 font-semibold">Código · Produto</th>
                  <th className="py-2 px-3 font-semibold">Categoria</th>
                  <th className="py-2 px-3 font-semibold text-right">Qtd</th>
                  <th className="py-2 px-3 font-semibold text-right">Custo / Deprec.</th>
                  <th className="py-2 px-3 font-semibold text-right">Reposição</th>
                  <th className="py-2 px-3 font-semibold text-right">Receita · Payback</th>
                  <th className="py-2 px-3 font-semibold text-right">ROI / Giro</th>
                  <th className="py-2 px-3 font-semibold text-right">Etiquetas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2FA]">
                {filteredProductRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-[#7C88A8] text-[0.76rem]">
                      Nenhum item encontrado com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  filteredProductRows.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F8FAFE]">
                      <td className="py-2 px-3 min-w-0">
                        <div>
                          <span className="font-mono font-bold text-[#163BB8] mr-1.5">
                            {row.codigo}
                          </span>
                          <span className="font-semibold text-[#0E1A3B]">{row.nome}</span>
                        </div>
                        {row.dataCompra && (
                          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
                            Compra: {formatDateBR(row.dataCompra)} ({row.ageMonths}m)
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[#526082]">{row.categoriaNome}</td>
                      <td className="py-2 px-3 text-right ld-tabular font-semibold">
                        {row.estoqueTotal}
                      </td>
                      <td className="py-2 px-3 text-right ld-tabular">
                        {canViewCosts ? (
                          <div>
                            <div className="font-semibold text-[#0E1A3B]">
                              {formatBRL(row.costTotalCents)}
                            </div>
                            <div className="text-[0.68rem] text-[#7C88A8]">
                              Atual: {formatBRL(row.depreciatedTotalCents)}
                            </div>
                          </div>
                        ) : (
                          'Restrito'
                        )}
                      </td>
                      <td className="py-2 px-3 text-right ld-tabular font-semibold text-[#163BB8]">
                        {formatBRL(row.replacementTotalCents)}
                      </td>
                      <td className="py-2 px-3 text-right ld-tabular">
                        {canViewCosts ? (
                          <div>
                            <div className="font-semibold text-[#15803D]">
                              {formatBRL(row.revenueCents)}
                            </div>
                            <div
                              className={`text-[0.68rem] font-semibold ${
                                row.isPaidOff ? 'text-[#15803D]' : 'text-[#526082]'
                              }`}
                            >
                              {row.isPaidOff
                                ? `Se pagou (${row.paybackPct}%)`
                                : `Payback: ${row.paybackPct}%`}
                            </div>
                          </div>
                        ) : (
                          'Restrito'
                        )}
                      </td>
                      <td className="py-2 px-3 text-right ld-tabular">
                        {canViewCosts && (
                          <div
                            className={`font-semibold ${
                              row.roiPct >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {row.roiPct}%
                          </div>
                        )}
                        <div
                          className={`text-[0.68rem] ${
                            row.isIdleAlert ? 'text-[#B45309] font-semibold' : 'text-[#7C88A8]'
                          }`}
                        >
                          {row.daysIdle !== null
                            ? row.isIdleAlert
                              ? `Parado ${row.daysIdle}d`
                              : `${row.daysIdle}d última loc.`
                            : 'Sem histórico'}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right ld-tabular">
                        <button
                          type="button"
                          onClick={() => {
                            setUnitProductFilter(row.id);
                            setGenProductId(row.id);
                            setActiveTab('Etiquetas e peças');
                          }}
                          className="text-[#163BB8] font-semibold hover:underline cursor-pointer ld-no-print"
                        >
                          {row.unitsCount} peça(s)
                        </button>
                        <span className="ld-print-only">{row.unitsCount}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </UiCard>
      )}

      {/* ---------- ABA 2: BALANÇO PATRIMONIAL ---------- */}
      {activeTab === 'Balanço patrimonial' && (
        <PatrimonyBalanceTab
          balanceSheet={balanceSheet}
          canViewCosts={canViewCosts}
          canViewFinance={canViewFinance}
          onOpenReport={() => setReportModalOpen(true)}
          onGoToInternalAssets={() => setActiveTab('Bens internos')}
        />
      )}

      {/* ---------- ABA 3: ETIQUETAS E PEÇAS ---------- */}
      {activeTab === 'Etiquetas e peças' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden ld-print-expand">
          {/* Barra 1: Bipagem rápida e modo conferência física */}
          <UiCard className="p-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 ld-no-print bg-[#F8FAFE]">
            <form onSubmit={handleScanSubmit} className="flex flex-wrap items-center gap-2 flex-1 min-w-[18rem]">
              <div className="flex items-center gap-1.5 text-[0.74rem] font-bold text-[#0E1A3B]">
                <ScanBarcode className="w-4 h-4 text-[#163BB8]" />
                <span>Bipar etiqueta:</span>
              </div>
              <input
                ref={scanInputRef}
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Leia QR/EAN-13 ou digite PAT/código e tecle Enter"
                className="flex-1 min-w-[13rem] h-8 rounded-lg border border-[#CED8EC] bg-white px-2.5 text-[0.74rem] text-[#0E1A3B] outline-none focus:border-[#163BB8]"
              />
              <UiButton type="submit" size="sm" variant="secondary">
                Conferir
              </UiButton>
            </form>

            <div className="flex flex-wrap items-center gap-3 text-[0.72rem] text-[#526082]">
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={openModalOnScan}
                  onChange={(e) => setOpenModalOnScan(e.target.checked)}
                />
                <span>Abrir ficha ao bipar</span>
              </label>
              <button
                type="button"
                onClick={() => setAuditMode((v) => !v)}
                className={`h-8 px-2.5 rounded-lg border text-[0.72rem] font-semibold cursor-pointer ${
                  auditMode
                    ? 'bg-[#163BB8] text-white border-[#163BB8]'
                    : 'bg-white text-[#0E1A3B] border-[#CED8EC] hover:bg-[#F1F5FC]'
                }`}
              >
                {auditMode
                  ? `Conferência: ${auditTotals.scannedCount}/${auditTotals.totalExpected} (${auditTotals.missingCount} faltam)`
                  : 'Modo Conferência do Galpão'}
              </button>
            </div>
          </UiCard>

          {auditMode && (
            <UiCard className="px-3.5 py-2 border-[#C7D4F5] bg-[#EEF4FF] flex flex-wrap items-center justify-between gap-2 shrink-0 ld-no-print">
              <div className="text-[0.74rem] text-[#0E1A3B]">
                <strong className="text-[#163BB8] ld-tabular">
                  Conferência ativa: {auditTotals.scannedCount} de {auditTotals.totalExpected} peça(s) bipada(s)
                </strong>
                {auditTotals.missingCount > 0 ? (
                  <span className="text-[#526082] ml-2">
                    Pendentes: {auditTotals.missingPreview.map((m) => m.unit.numeroPatrimonio).join(', ')}
                    {auditTotals.missingCount > 5 ? ` (+${auditTotals.missingCount - 5})` : ''}
                  </span>
                ) : (
                  <span className="text-[#15803D] font-semibold ml-2">
                    Todas as peças ativas foram conferidas!
                  </span>
                )}
              </div>
              {sessionScannedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSessionScannedIds([])}
                  className="text-[0.72rem] font-semibold text-[#163BB8] hover:underline cursor-pointer"
                >
                  Zerar contagem
                </button>
              )}
            </UiCard>
          )}

          {/* Barra 2: Gerador em lote + formato de impressão + seleção */}
          <UiCard className="p-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 ld-no-print">
            <div className="flex flex-wrap items-center gap-2">
              <QrCode className="w-4 h-4 text-[#163BB8]" />
              <select
                aria-label="Produto para gerar etiquetas"
                value={selectedGenProductId}
                onChange={(e) => setGenProductId(e.target.value)}
                className="h-8 rounded-lg border border-[#CED8EC] bg-white px-2 text-[0.74rem] text-[#0E1A3B] max-w-[14rem]"
              >
                {activePhysicalProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo} · {p.nome} ({p.unidades.length} etiq.)
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={50}
                aria-label="Quantidade de etiquetas a gerar"
                value={genQuantity}
                onChange={(e) =>
                  setGenQuantity(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                }
                className="w-14 h-8 rounded-lg border border-[#CED8EC] bg-white px-2 text-[0.74rem] text-center ld-tabular"
              />
              <UiButton size="sm" onClick={handleGenerateBatchUnits}>
                Gerar etiquetas
              </UiButton>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Formato das etiquetas na impressão"
                value={labelFormat}
                onChange={(e) => setLabelFormat(e.target.value as LabelPrintFormat)}
                className="h-8 rounded-lg border border-[#CED8EC] bg-white px-2 text-[0.72rem] text-[#0E1A3B]"
              >
                <option value="a4-3col">A4 Padrão (3 colunas)</option>
                <option value="a4-4col">A4 Compacta (4 colunas)</option>
                <option value="thermal-80mm">Térmica / Etiquetadora (80mm)</option>
              </select>

              <label className="flex items-center gap-1 text-[0.72rem] text-[#526082] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showReplacementOnLabel}
                  onChange={(e) => setShowReplacementOnLabel(e.target.checked)}
                />
                <span>Valor na etiqueta</span>
              </label>

              <button
                type="button"
                onClick={hasActiveSelection ? clearUnitSelection : selectAllFilteredUnits}
                className="h-8 px-2.5 rounded-lg border border-[#CED8EC] bg-white hover:bg-[#F1F5FC] text-[0.72rem] font-semibold text-[#0E1A3B] cursor-pointer"
              >
                {hasActiveSelection
                  ? `Limpar seleção (${selectedVisibleCount})`
                  : 'Selecionar visíveis'}
              </button>
            </div>
          </UiCard>

          {filteredUnits.length === 0 ? (
            <UiCard className="p-8 text-center text-[0.76rem] text-[#7C88A8] ld-no-print">
              Nenhuma etiqueta patrimonial encontrada. Selecione um produto acima e clique em{' '}
              <strong>Gerar etiquetas</strong> para numerar as peças com QR Code e EAN-13.
            </UiCard>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 ld-print-expand">
              <div
                className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 ${labelGridPrintClass} ld-print-expand`}
              >
                {filteredUnits.map((entry) => {
                  const st = UNIT_STATUS_META[entry.unit.status];
                  const isSelected = selectedSet.has(entry.unit.id);
                  const isScannedInSession = sessionScannedIds.includes(entry.unit.id);
                  // Quando há seleção ativa, etiquetas não selecionadas ficam ocultas apenas na impressão/PDF
                  const printHideClass = hasActiveSelection && !isSelected ? 'ld-no-print' : '';

                  return (
                    <div
                      key={entry.unit.id}
                      className={`rounded-xl border p-3 flex items-start justify-between gap-2.5 ld-print-keep ${
                        isSelected
                          ? 'border-[#163BB8] bg-[#F5F8FF]'
                          : isScannedInSession
                          ? 'border-[#16A34A] bg-[#F3FCF6]'
                          : 'border-[#DCE3F2] bg-white'
                      } ${printHideClass}`}
                    >
                      <div className="flex flex-col items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleUnitSelection(entry.unit.id)}
                          aria-label={
                            isSelected
                              ? `Desmarcar ${entry.unit.numeroPatrimonio}`
                              : `Selecionar ${entry.unit.numeroPatrimonio}`
                          }
                          className="text-[#526082] hover:text-[#163BB8] cursor-pointer ld-no-print"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-[#163BB8]" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                        <UnitQrCodeSvg
                          value={entry.unit.qrPayload}
                          label={entry.unit.numeroPatrimonio}
                          size={labelFormat === 'a4-4col' ? 40 : 48}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDetailUnitRef({
                              productId: entry.productId,
                              unitId: entry.unit.id,
                            })
                          }
                          className="text-left group cursor-pointer w-full"
                        >
                          <p className="text-[0.8rem] font-bold text-[#0E1A3B] group-hover:text-[#163BB8] ld-tabular break-words">
                            {entry.unit.numeroPatrimonio}
                          </p>
                          <p className="text-[0.68rem] text-[#526082] truncate ld-print-wrap">
                            {entry.productCode} · {entry.productName}
                          </p>
                        </button>
                        <p className="text-[0.68rem] text-[#526082] font-mono break-all">
                          EAN: {entry.unit.codigoBarras}
                        </p>
                        {showReplacementOnLabel && (
                          <p className="text-[0.68rem] text-[#163BB8] font-semibold ld-tabular">
                            Reposição: {formatBRL(entry.replacementCents)}
                          </p>
                        )}
                        {entry.unit.ultimaConferenciaEm && (
                          <p className="text-[0.68rem] text-[#15803D] ld-no-print ld-tabular">
                            Conferida em {formatDateBR(entry.unit.ultimaConferenciaEm)}
                          </p>
                        )}

                        <div className="mt-1.5 flex items-center justify-between gap-1.5 ld-no-print">
                          <select
                            aria-label={`Status de ${entry.unit.numeroPatrimonio}`}
                            value={entry.unit.status}
                            onChange={(e) => {
                              const nextStatus = e.target.value as ProductUnit['status'];
                              updateUnitStatus(entry.productId, entry.unit.id, nextStatus, actorName);
                              logAudit(
                                'Patrimônio',
                                'Alterou status de peça',
                                `${entry.unit.numeroPatrimonio} → ${UNIT_STATUS_META[nextStatus].label} por ${actorName}`
                              );
                            }}
                            className="h-7 rounded-lg border border-[#CED8EC] bg-[#F8FAFE] px-2 text-[0.68rem] font-semibold text-[#0E1A3B]"
                          >
                            <option value="disponivel">Disponível</option>
                            <option value="em_locacao">Em locação</option>
                            <option value="manutencao">Manutenção</option>
                            <option value="baixa">Baixa</option>
                          </select>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setDetailUnitRef({
                                  productId: entry.productId,
                                  unitId: entry.unit.id,
                                })
                              }
                              className="px-2 py-1 rounded-lg text-[0.68rem] font-semibold text-[#163BB8] hover:bg-[#E8EEFC] cursor-pointer"
                            >
                              Ficha
                            </button>
                            <button
                              type="button"
                              aria-label={`Remover etiqueta ${entry.unit.numeroPatrimonio}`}
                              onClick={() =>
                                requestConfirmDelete({
                                  title: 'Remover etiqueta patrimonial?',
                                  message: `A peça "${entry.unit.numeroPatrimonio}" (${entry.productName}) deixará de constar na lista de etiquetas individuais.`,
                                  onConfirm: () => {
                                    removeUnit(entry.productId, entry.unit.id);
                                    setSelectedUnitIds((prev) =>
                                      prev.filter((id) => id !== entry.unit.id)
                                    );
                                    logAudit(
                                      'Patrimônio',
                                      'Removeu etiqueta patrimonial',
                                      `${entry.unit.numeroPatrimonio} por ${actorName}`
                                    );
                                    onNotify(
                                      `Etiqueta ${entry.unit.numeroPatrimonio} removida.`,
                                      'info'
                                    );
                                  },
                                })
                              }
                              className="p-1.5 rounded-lg text-[#7C88A8] hover:text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                              title="Remover etiqueta"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="ld-print-only mt-0.5">
                          <span className="text-[0.68rem] font-semibold" style={{ color: st.color }}>
                            {st.label}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 ld-no-print">
                        <UiStatusTag label={st.label} bg={st.bg} color={st.color} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- ABA 4: BENS DE USO INTERNO ---------- */}
      {activeTab === 'Bens internos' && (
        <PatrimonyInternalAssetsTab
          actorName={actorName}
          searchQuery={searchQuery}
          canViewCosts={canViewCosts}
          onNotify={onNotify}
          assets={internalAssetsProp}
        />
      )}

      {/* ---------- ABA 5: AVARIAS E BAIXAS ---------- */}
      {activeTab === 'Avarias e baixas' && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden ld-print-expand">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0 ld-print-grid-3">
            <UiCard className="px-4 py-2.5 flex items-center justify-between ld-print-keep">
              <div>
                <p className="text-[0.68rem] font-semibold text-[#526082]">Ocorrências registradas</p>
                <p className="text-[1.05rem] font-extrabold text-[#0E1A3B] ld-tabular">
                  {filteredDamages.length}
                </p>
              </div>
              <AlertTriangle className="w-5 h-5 text-[#D97706]" />
            </UiCard>

            <UiCard className="px-4 py-2.5 ld-print-keep">
              <p className="text-[0.68rem] font-semibold text-[#526082]">Prejuízo / Custo estimado</p>
              <p className="text-[1.05rem] font-extrabold text-[#B91C1C] ld-tabular">
                {formatBRL(overview.totalDamageLossCents)}
              </p>
            </UiCard>

            <UiCard className="px-4 py-2.5 ld-print-keep">
              <p className="text-[0.68rem] font-semibold text-[#526082]">Avarias cobradas</p>
              <p className="text-[1.05rem] font-extrabold text-[#15803D] ld-tabular">
                {formatBRL(overview.totalDamageChargedCents)}
              </p>
            </UiCard>
          </div>

          <UiCard className="flex-1 min-h-0 flex flex-col overflow-hidden ld-print-expand">
            <div className="px-4 py-2.5 border-b border-[#DCE3F2] flex items-center justify-between gap-2 shrink-0">
              <h2 className="text-[0.84rem] font-bold text-[#0E1A3B]">
                Histórico de avarias, consertos e baixas patrimoniais
              </h2>
            </div>

            <div className="flex-1 min-h-0 overflow-auto ld-print-expand">
              <table className="w-full text-left border-collapse text-[0.74rem]">
                <thead className="sticky top-0 bg-[#F8FAFE] border-b border-[#DCE3F2] text-[0.68rem] text-[#526082] uppercase">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Origem</th>
                    <th className="py-2 px-3 font-semibold">Referência</th>
                    <th className="py-2 px-3 font-semibold">Item</th>
                    <th className="py-2 px-3 font-semibold">Responsável / Cliente</th>
                    <th className="py-2 px-3 font-semibold text-right">Qtd</th>
                    <th className="py-2 px-3 font-semibold text-right">Custo / Perda</th>
                    <th className="py-2 px-3 font-semibold">Situação</th>
                    <th className="py-2 px-3 font-semibold text-right ld-no-print">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2FA]">
                  {filteredDamages.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[#7C88A8] text-[0.76rem]">
                        Nenhuma avaria, baixa ou manutenção patrimonial registrada até o momento.
                      </td>
                    </tr>
                  ) : (
                    filteredDamages.map((d) => (
                      <tr key={d.id} className="hover:bg-[#F8FAFE]">
                        <td className="py-2 px-3 font-semibold text-[#163BB8]">{d.origem}</td>
                        <td className="py-2 px-3 font-mono text-[#0E1A3B]">{d.referencia}</td>
                        <td className="py-2 px-3 font-semibold text-[#0E1A3B]">{d.produtoNome}</td>
                        <td className="py-2 px-3 text-[#526082]">{d.clienteOuResponsavel}</td>
                        <td className="py-2 px-3 text-right ld-tabular">{d.quantidade}</td>
                        <td className="py-2 px-3 text-right ld-tabular font-semibold text-[#B91C1C]">
                          {formatBRL(d.custoOuPerdaCents)}
                        </td>
                        <td className="py-2 px-3 text-[#526082]">{d.statusLabel}</td>
                        <td className="py-2 px-3 text-right ld-no-print">
                          <div className="inline-flex items-center gap-1.5">
                            {d.orderId && d.orderStatus !== 'concluida' && (
                              <button
                                type="button"
                                onClick={() => {
                                  releaseMaintenanceOrder(d.orderId!, actorName);
                                  logAudit(
                                    'Patrimônio',
                                    'Concluiu conserto patrimonial',
                                    `${d.referencia} (${d.produtoNome}) por ${actorName}`
                                  );
                                  onNotify(`Ordem ${d.referencia} concluída e liberada!`, 'success');
                                }}
                                className="px-2 py-1 rounded-lg bg-[#E7F8EE] text-[#15803D] font-semibold text-[0.68rem] hover:brightness-95 cursor-pointer"
                              >
                                Concluir
                              </button>
                            )}

                            {d.unitId && d.unitStatus === 'manutencao' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateUnitStatus(
                                      d.produtoId,
                                      d.unitId!,
                                      'disponivel',
                                      actorName,
                                      'Liberada da manutenção'
                                    );
                                    onNotify(`${d.referencia} marcada como disponível!`, 'success');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-[#E7F8EE] text-[#15803D] font-semibold text-[0.68rem] hover:brightness-95 cursor-pointer"
                                >
                                  Disponível
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDamageModalState({
                                      open: true,
                                      productId: d.produtoId,
                                      unitId: d.unitId,
                                      type: 'descarte',
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-[#FEE2E2] text-[#B91C1C] font-semibold text-[0.68rem] hover:brightness-95 cursor-pointer"
                                >
                                  Dar Baixa
                                </button>
                              </>
                            )}

                            {d.unitId && d.unitStatus === 'baixa' && (
                              <button
                                type="button"
                                onClick={() => {
                                  updateUnitStatus(
                                    d.produtoId,
                                    d.unitId!,
                                    'disponivel',
                                    actorName,
                                    'Restaurada ao acervo'
                                  );
                                  onNotify(`${d.referencia} restaurada para disponível.`, 'info');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E8EEFC] text-[#163BB8] font-semibold text-[0.68rem] hover:brightness-95 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Restaurar
                              </button>
                            )}

                            {!d.orderId && !d.unitId && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDamageModalState({
                                    open: true,
                                    productId: d.produtoId,
                                    type: 'conserto',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#CED8EC] bg-white text-[#0E1A3B] font-semibold text-[0.68rem] hover:bg-[#F1F5FC] cursor-pointer"
                              >
                                <Wrench className="w-3 h-3 text-[#B45309]" />
                                Abrir O.S.
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </UiCard>
        </div>
      )}

      {printFooter.trim() && (
        <p className="ld-print-only text-center text-[0.68rem] text-[#526082] whitespace-pre-line pt-2 border-t border-[#DCE3F2]">
          {printFooter}
        </p>
      )}

      {/* Modal: Ficha Individual da Peça */}
      <UnitDetailModal
        entry={detailUnitEntry}
        canViewCosts={canViewCosts}
        onClose={() => setDetailUnitRef(null)}
        onChangeStatus={(productId, unitId, status, note) => {
          updateUnitStatus(productId, unitId, status, actorName, note);
          logAudit(
            'Patrimônio',
            'Alterou status na ficha da peça',
            `Peça ${detailUnitEntry?.unit.numeroPatrimonio ?? unitId} → ${UNIT_STATUS_META[status].label} por ${actorName}`
          );
          onNotify(`Status atualizado para ${UNIT_STATUS_META[status].label}.`, 'success');
        }}
        onSaveNote={(productId, unitId, note) => {
          updateUnitNote(productId, unitId, note, actorName);
          onNotify('Observação salva na ficha da peça.', 'success');
        }}
        onOpenDamageModal={(productId, unitId, presetType) => {
          setDetailUnitRef(null);
          setDamageModalState({
            open: true,
            productId,
            unitId,
            type: presetType,
          });
        }}
      />

      {/* Modal: Registrar Conserto ou Baixa Patrimonial */}
      <RegisterDamageModal
        open={damageModalState.open}
        products={activePhysicalProducts}
        initialProductId={damageModalState.productId}
        initialUnitId={damageModalState.unitId}
        initialType={damageModalState.type}
        actorName={actorName}
        onClose={() => setDamageModalState({ open: false })}
        onSubmit={handleRegisterDamageSubmit}
      />

      {/* Modal: Laudo Oficial de Inventário Patrimonial */}
      <PatrimonyOfficialReportModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        overview={overview}
        balanceSheet={balanceSheet}
        internalAssets={internalAssets}
        actorName={actorName}
        canViewCosts={canViewCosts}
        canViewFinance={canViewFinance}
      />
    </div>
  );
};
