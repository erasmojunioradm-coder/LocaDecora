import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  Lock,
  MessageCircle,
  Printer,
  Search,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  UiButton,
  UiCard,
  UiPagination,
  UiSelect,
} from '../../shared/ui';
import { formatDateBR, todayLocal } from '../../shared/utils/dates';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import {
  exportCurrentViewAsPdf,
  formatPdfExportFeedback,
  printCurrentViewWithTitle,
} from '../../shared/utils/printDocument';
import { useAccessStore } from '../acesso/accessStore';
import { getActivePermissionContext } from '../acesso/permissions';
import { useCatalogStore } from '../catalogo/catalogStore';
import { useCustomersStore } from '../clientes/customersStore';
import { useStockStore } from '../estoque/stockStore';
import { computeMonthlyDre } from '../financeiro/financeCalculations';
import {
  buildAllPayables,
  buildAllReceivables,
  computeSellerCommissions,
  useFinanceStore,
} from '../financeiro/financeStore';
import { useAdvancedRentalsStore } from '../locacao/advanced/advancedStore';
import { useRentalsStore } from '../locacao/rentalsStore';
import { useOperationStore } from '../operacao/operationStore';
import { useQuotesStore } from '../orcamentos/quotesStore';
import { usePdvStore } from '../pdv/pdvStore';
import { defaultWhatsAppProvider } from '../whatsapp/whatsappProvider';
import {
  buildCsvContent,
  buildMinimalXlsxBytes,
  buildReportShareText,
  copyTextWithFallback,
  triggerFileDownload,
} from './exportHelpers';
import {
  buildReportOutput,
  REPORT_CATALOG,
  resolvePeriodRange,
  type PeriodPreset,
  type ReportCategoryId,
} from './reportsEngine';

const ROWS_PER_PAGE = 5;

const PERIOD_OPTIONS: Array<{ value: PeriodPreset; label: string }> = [
  { value: 'hoje', label: 'Hoje' },
  { value: 'semana', label: 'Semana (7 dias)' },
  { value: 'mes', label: 'Mês atual' },
  { value: 'ano', label: 'Ano atual' },
  { value: 'personalizado', label: 'Personalizado' },
];

const COMPACT_PRINT_HEADER_RE =
  /^(#|qtd|quant|c[oó]d|codigo|data|m[eê]s|per[ií]odo|valor|total|receita|custo|saldo|lucro|ticket|margem|taxa|%|status|parc|dias|ano|itens|loca[cç][oõ]es|vendas)/i;
const COMPACT_PRINT_VALUE_RE =
  /^(?:-?R\$\s*[\d.,]+|\d{2}\/\d{2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|-?\d[\d.,]*\s*%?|[A-Z]{2,5}-\d[\w-]*|\d+\/\d+)$/;

function isCompactPrintHeader(label: string): boolean {
  return COMPACT_PRINT_HEADER_RE.test(label.trim());
}

function isCompactPrintCell(value: string | number): boolean {
  const s = String(value ?? '').trim();
  if (!s) return false;
  if (s.length > 22) return false;
  return COMPACT_PRINT_VALUE_RE.test(s);
}

export const ReportsView: React.FC<{
  actorName: string;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ actorName, onNotify }) => {
  const todayIso = todayLocal();
  const [selectedId, setSelectedId] = useState<ReportCategoryId>('resumo_dono');
  const [preset, setPreset] = useState<PeriodPreset>('mes');
  const [customStart, setCustomStart] = useState<string>(`${todayIso.slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState<string>(todayIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [exportMenuOpen]);

  const accessState = useSyncExternalStore(
    useAccessStore.subscribe,
    useAccessStore.getState,
    useAccessStore.getState
  );
  const {
    users,
    roles,
    currentUserId,
    isAuthenticated,
    company,
    printHeader,
    printFooter,
    rentalRules,
    logAudit,
  } = accessState;
  const { isHeadlessTest } = getActivePermissionContext();
  const currentUser = users.find((u) => u.id === currentUserId && u.ativo) ?? null;
  const currentRole = currentUser ? roles.find((r) => r.id === currentUser.papelId) : null;
  const canViewReports =
    isHeadlessTest ||
    Boolean(
      isAuthenticated &&
        currentRole &&
        (currentRole.sensitive.verFinanceiro ||
          currentRole.modules.relatorios?.includes('ver'))
    );

  const rentals = useRentalsStore((s) => s.rentals);
  const addendums = useAdvancedRentalsStore((s) => s.addendums);
  const quotes = useQuotesStore((s) => s.quotes);
  const { sales, register, pastRegisters } = usePdvStore();
  const { items: products, categories } = useCatalogStore();
  const customers = useCustomersStore((s) => s.customers);
  const { maintenanceOrders, lostDemands } = useStockStore();
  const { manualReceivables, linkedOverrides, payables, paidCommissions } = useFinanceStore();
  const { dailySteps, cardsByRentalId } = useOperationStore();

  const period = useMemo(
    () => resolvePeriodRange(preset, todayIso, customStart, customEnd),
    [preset, todayIso, customStart, customEnd]
  );

  const receivables = useMemo(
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

  const commissions = useMemo(
    () =>
      computeSellerCommissions({
        monthPrefix: period.startIso.slice(0, 7),
        users,
        sales,
        rentals,
        paidCommissions,
      }),
    [period.startIso, users, sales, rentals, paidCommissions]
  );

  const dre = useMemo(
    () =>
      computeMonthlyDre({
        monthPrefix: period.startIso.slice(0, 7),
        receivables,
        payables: computedPayables,
        commissionsCents: commissions.reduce((s, c) => s + c.comissaoCents, 0),
      }),
    [period.startIso, receivables, computedPayables, commissions]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return REPORT_CATALOG;
    return REPORT_CATALOG.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.categoryGroup.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const groupedCatalog = useMemo(() => {
    const map = new Map<string, typeof REPORT_CATALOG>();
    for (const item of filteredCatalog) {
      const list = map.get(item.categoryGroup) ?? [];
      list.push(item);
      map.set(item.categoryGroup, list);
    }
    return Array.from(map.entries());
  }, [filteredCatalog]);

  const report = useMemo(
    () =>
      buildReportOutput(selectedId, {
        todayIso,
        period,
        rentals,
        addendums,
        quotes,
        sales,
        register,
        pastRegisters,
        products,
        categories,
        customers,
        maintenanceOrders,
        lostDemands,
        receivables,
        payables: computedPayables,
        dre,
        commissions,
        dailySteps,
        cardsByRentalId,
        users,
        companyName: resolveCompanyDisplayName(company.nomeFantasia),
      }),
    [
      selectedId,
      todayIso,
      period,
      rentals,
      addendums,
      quotes,
      sales,
      register,
      pastRegisters,
      products,
      categories,
      customers,
      maintenanceOrders,
      lostDemands,
      receivables,
      computedPayables,
      dre,
      commissions,
      dailySteps,
      cardsByRentalId,
      users,
      company.nomeFantasia,
    ]
  );

  const totalPages = Math.max(1, Math.ceil(report.rows.length / ROWS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pageStartIdx = (safePage - 1) * ROWS_PER_PAGE;
  const pageEndIdx = safePage * ROWS_PER_PAGE;

  const hasOnlyIntegerChartValues = useMemo(() => {
    for (const row of report.chartData) {
      for (const bar of report.chartBars) {
        const val = Number(row[bar.key] ?? 0);
        if (!Number.isInteger(val)) return false;
      }
    }
    return true;
  }, [report.chartData, report.chartBars]);

  const maxPrintChartValue = useMemo(() => {
    let maxVal = 0;
    for (const row of report.chartData) {
      for (const bar of report.chartBars) {
        const val = Math.abs(Number(row[bar.key] ?? 0));
        if (val > maxVal) maxVal = val;
      }
    }
    return maxVal || 1;
  }, [report.chartData, report.chartBars]);

  const handleSelectReport = (id: ReportCategoryId) => {
    setSelectedId(id);
    setPage(1);
    setCopiedWhatsApp(false);
  };

  const handleExportCsv = () => {
    const csv = buildCsvContent(report.columns, report.rows);
    const filename = `ld-relatorio-${report.id}-${period.startIso}.csv`;
    triggerFileDownload(csv, filename, 'text/csv;charset=utf-8;');
    logAudit('Relatórios', 'Exportou CSV', `${report.title} (${period.label}) por ${actorName}`);
    onNotify(`Planilha CSV "${filename}" baixada com sucesso.`, 'success');
  };

  const handleExportXlsx = () => {
    const bytes = buildMinimalXlsxBytes(report.title, report.columns, report.rows);
    const filename = `ld-relatorio-${report.id}-${period.startIso}.xlsx`;
    triggerFileDownload(
      bytes,
      filename,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    logAudit('Relatórios', 'Exportou Excel', `${report.title} (${period.label}) por ${actorName}`);
    onNotify(`Arquivo Excel "${filename}" baixado com sucesso.`, 'success');
  };

  const shareText = useMemo(
    () =>
      buildReportShareText(
        report,
        resolveCompanyDisplayName(company.nomeFantasia),
        period.label
      ),
    [report, company.nomeFantasia, period.label]
  );

  const handlePrint = () => {
    logAudit(
      'Relatórios',
      'Imprimiu relatório',
      `${report.title} (${period.label}) por ${actorName}`
    );
    printCurrentViewWithTitle(
      `Relatorio_${report.title}_${period.label}`,
      'a4-landscape'
    );
  };

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const result = await exportCurrentViewAsPdf(
        `Relatorio_${report.title}_${period.label}`,
        'a4-landscape'
      );
      if (result.ok && !result.fallbackToPrintDialog) {
        logAudit(
          'Relatórios',
          'Baixou PDF do relatório',
          `${report.title} (${period.label}) por ${actorName}`
        );
      }
      const feedback = formatPdfExportFeedback(result);
      if (feedback) {
        onNotify(feedback.message, feedback.tone);
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const handleCopyWhatsApp = async () => {
    const ok = await copyTextWithFallback(shareText);
    if (ok) {
      setCopiedWhatsApp(true);
      window.setTimeout(() => setCopiedWhatsApp(false), 2500);
      onNotify('Resumo copiado! Agora é só colar onde quiser.', 'success');
    } else {
      onNotify('Não foi possível copiar automaticamente. Use o botão "Enviar WhatsApp".', 'warning');
    }
  };

  if (!canViewReports) {
    return (
      <div className="w-full h-full flex items-center justify-center p-6 bg-[#F1F5FC]">
        <UiCard className="max-w-md p-6 text-center flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#E8EEFC] text-[#163BB8] flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-[1.05rem] font-bold text-[#0E1A3B]">
            Relatórios restritos ao perfil atual
          </h2>
          <p className="text-[0.82rem] text-[#526082]">
            Peça ao administrador para liberar o acesso ao módulo de Relatórios ou entre com um perfil de gerência.
          </p>
        </UiCard>
      </div>
    );
  }

  const xKey =
    report.chartData.length > 0
      ? Object.keys(report.chartData[0]).find((k) => k === 'nome' || k === 'mes') ?? 'nome'
      : 'nome';

  const calloutStyle =
    report.attentionTone === 'danger'
      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
      : report.attentionTone === 'warning'
      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
      : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]';

  return (
    <div className="w-full h-full flex flex-col gap-3 p-4 overflow-hidden bg-[#F1F5FC] ld-print-expand ld-report-print-root">
      {/* Cabeçalho institucional exclusivo de impressão */}
      <div className="ld-print-only border-b-2 border-[#163BB8] pb-3 mb-2">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            {getSafeCompanyLogoUrl(company.logoDataUrl) && (
              <img
                src={getSafeCompanyLogoUrl(company.logoDataUrl)!}
                alt={resolveCompanyDisplayName(company.nomeFantasia)}
                className="h-9 max-w-[120px] object-contain shrink-0"
              />
            )}
            <div className="min-w-0 space-y-0.5">
              <p className="text-[0.68rem] leading-snug font-bold uppercase tracking-[0.06em] text-[#526082]">
                {resolveCompanyDisplayName(company.nomeFantasia)}
              </p>
              {printHeader.trim() && (
                <p className="text-[0.68rem] leading-snug text-[#163BB8] font-semibold whitespace-pre-line">
                  {printHeader}
                </p>
              )}
            </div>
          </div>
          <p className="text-[0.7rem] leading-snug text-[#526082] ld-tabular shrink-0 text-right">
            Emitido em {formatDateBR(todayIso)} · {actorName}
          </p>
        </div>
      </div>

      {/* Cabeçalho com período, comparação e ações de exportação */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-[1.2rem] font-extrabold text-[#0E1A3B] leading-tight">
            Relatórios e Decisões
          </h1>
          <p className="text-[0.76rem] leading-normal text-[#526082] ld-tabular ld-report-print-nowrap-off">
            Período: <strong className="text-[#0E1A3B]">{period.label}</strong> · Comparado com{' '}
            {formatDateBR(period.prevStartIso)} a {formatDateBR(period.prevEndIso)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 ld-no-print">
          <div className="w-40">
            <UiSelect
              aria-label="Período do relatório"
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value as PeriodPreset);
                setPage(1);
              }}
              options={PERIOD_OPTIONS}
            />
          </div>

          {preset === 'personalizado' && (
            <div className="flex items-center gap-1.5 bg-white border border-[#CED8EC] rounded-[0.65rem] px-2.5 py-1.5 text-[0.76rem]">
              <input
                type="date"
                aria-label="Data inicial"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  setPage(1);
                }}
                className="text-[#0E1A3B] rounded focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#163BB8]"
              />
              <span className="text-[#7C88A8]">até</span>
              <input
                type="date"
                aria-label="Data final"
                value={customEnd}
                onChange={(e) => {
                  setCustomEnd(e.target.value);
                  setPage(1);
                }}
                className="text-[#0E1A3B] rounded focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#163BB8]"
              />
            </div>
          )}

          <UiButton
            size="sm"
            onClick={() => void handleDownloadPdf()}
            disabled={exportingPdf}
          >
            <FileDown className="w-3.5 h-3.5" />
            {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
          </UiButton>

          <UiButton variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
            Imprimir
          </UiButton>

          <div ref={exportMenuRef} className="relative">
            <UiButton
              variant="outline"
              size="sm"
              onClick={() => setExportMenuOpen((prev) => !prev)}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#15803D]" />
              Planilha
              <ChevronDown className="w-3.5 h-3.5 text-[#526082]" />
            </UiButton>
            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-[#DCE3F2] bg-white shadow-lg py-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportXlsx();
                  }}
                  className="w-full px-3 py-2 text-left text-[0.78rem] font-medium text-[#0E1A3B] hover:bg-[#F1F5FC] inline-flex items-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#15803D]" />
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportCsv();
                  }}
                  className="w-full px-3 py-2 text-left text-[0.78rem] font-medium text-[#0E1A3B] hover:bg-[#F1F5FC] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#2E3D66]" />
                  CSV (.csv)
                </button>
              </div>
            )}
          </div>

          <UiButton variant="secondary" size="sm" onClick={() => void handleCopyWhatsApp()}>
            {copiedWhatsApp ? (
              <Check className="w-3.5 h-3.5 text-[#15803D]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedWhatsApp ? 'Copiado!' : 'Copiar resumo'}
          </UiButton>

          <a
            href={defaultWhatsAppProvider.buildSendUrl('', shareText)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              logAudit(
                'Relatórios',
                'Abriu resumo do relatório no WhatsApp',
                `${report.title} (${period.label}) por ${actorName}`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[0.65rem] bg-[#15803D] hover:bg-[#166534] text-white text-[0.76rem] font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Enviar WhatsApp
          </a>
        </div>
      </div>

      {/* Corpo principal sem rolagem externa */}
      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3 overflow-hidden ld-print-expand">
        {/* Coluna esquerda: busca e catálogo das 11 categorias */}
        <UiCard className="col-span-3 min-h-0 flex flex-col p-3 overflow-hidden ld-no-print">
          <div className="relative mb-2.5 shrink-0">
            <Search className="w-3.5 h-3.5 text-[#7C88A8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar relatório..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#CED8EC] bg-[#F5F8FE] text-[0.78rem] text-[#0E1A3B] placeholder:text-[#7C88A8] focus:bg-white focus:border-[#163BB8] focus:outline-none"
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5">
            {groupedCatalog.length === 0 ? (
              <p className="text-[0.76rem] text-[#7C88A8] py-6 text-center">
                Nenhum relatório encontrado para “{searchQuery}”.
              </p>
            ) : (
              groupedCatalog.map(([group, items]) => (
                <div key={group}>
                  <p className="px-2 pb-1 text-[0.66rem] font-bold uppercase tracking-wider text-[#7C88A8]">
                    {group}
                  </p>
                  <div className="space-y-0.5">
                    {items.map((item) => {
                      const active = item.id === selectedId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectReport(item.id)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-[0.78rem] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#E8EEFC] text-[#163BB8] font-semibold'
                              : 'text-[#2E3D66] hover:bg-[#F3F6FC] hover:text-[#0E1A3B]'
                          }`}
                        >
                          {item.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </UiCard>

        {/* Coluna direita: resumo 1 linha + atenção + KPIs + gráfico + tabela paginada */}
        <div className="col-span-9 min-h-0 flex flex-col gap-3 overflow-hidden ld-print-col-full ld-print-expand">
          <UiCard className="p-3.5 shrink-0 flex flex-col gap-2.5 ld-report-print-card">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 w-full space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-[0.68rem] font-bold uppercase tracking-wider text-[#163BB8]">
                    {report.categoryGroup}
                  </span>
                </div>
                <h2 className="text-[1.02rem] leading-snug font-bold text-[#0E1A3B] truncate ld-report-print-nowrap-off">
                  {report.title}
                </h2>
                <p className="text-[0.78rem] leading-normal text-[#2E3D66] truncate ld-report-print-nowrap-off">
                  {report.oneLineSummary}
                </p>
              </div>
            </div>

            <div
              className={`flex items-start sm:items-center gap-2 px-3 py-2 rounded-xl border text-[0.76rem] leading-snug font-medium ${calloutStyle}`}
            >
              {report.attentionTone === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span className="min-w-0 leading-snug">{report.attentionCallout}</span>
            </div>
          </UiCard>

          {/* 4 KPIs principais */}
          <div className="grid grid-cols-4 gap-3 shrink-0 ld-report-print-kpis">
            {report.kpis.map((kpi) => {
              const deltaColor =
                kpi.deltaNum === undefined
                  ? 'text-[#526082]'
                  : kpi.deltaNum >= 0
                  ? 'text-[#15803D]'
                  : 'text-[#DC2626]';
              return (
                <UiCard key={kpi.label} className="p-3 flex flex-col justify-between ld-report-print-card">
                  <p className="text-[0.72rem] font-medium text-[#526082] truncate ld-report-print-nowrap-off">
                    {kpi.label}
                  </p>
                  <p className="text-[1.18rem] font-extrabold text-[#0E1A3B] ld-tabular mt-1 truncate ld-report-print-nowrap-off">
                    {kpi.value}
                  </p>
                  <p className={`text-[0.7rem] font-semibold mt-0.5 truncate ld-report-print-nowrap-off ${deltaColor}`}>
                    {kpi.deltaLabel}
                  </p>
                </UiCard>
              );
            })}
          </div>

          {/* Gráfico adaptativo + Tabela paginada (empilhado e sem cortes na impressão) */}
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-3 overflow-hidden ld-print-expand ld-report-print-stack">
            <UiCard className="col-span-5 min-h-0 flex flex-col p-3.5 overflow-hidden ld-print-expand ld-report-print-card ld-report-print-chart">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 shrink-0">
                <h3 className="text-[0.82rem] font-bold text-[#0E1A3B] truncate ld-report-print-nowrap-off">
                  {report.chartTitle}
                </h3>
                {report.chartBars.length > 1 && (
                  <div className="ld-print-only-flex items-center gap-3 text-[0.68rem] text-[#526082]">
                    {report.chartBars.map((bar) => (
                      <span key={bar.key} className="inline-flex items-center gap-1">
                        <span
                          className="w-2.5 h-2.5 rounded-sm inline-block"
                          style={{ backgroundColor: bar.color }}
                        />
                        {bar.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Gráfico interativo na tela */}
              <div className="flex-1 min-h-0 w-full ld-no-print">
                {report.chartData.length === 0 ? (
                  <div className="w-full h-full flex items-center justify-center text-[0.78rem] text-[#7C88A8]">
                    Sem dados gráficos neste período.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    {report.chartType === 'area' ? (
                      <AreaChart data={report.chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#DCE3F2" vertical={false} />
                        <XAxis dataKey={xKey} tick={{ fontSize: 12, fill: '#526082' }} axisLine={false} tickLine={false} />
                        <YAxis
                          allowDecimals={!hasOnlyIntegerChartValues}
                          tick={{ fontSize: 12, fill: '#526082' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '10px',
                            border: '1px solid #DCE3F2',
                            fontSize: '12px',
                          }}
                        />
                        {report.chartBars.map((bar) => (
                          <Area
                            key={bar.key}
                            type="monotone"
                            dataKey={bar.key}
                            name={bar.name}
                            stroke={bar.color}
                            fill={bar.color}
                            fillOpacity={0.14}
                            strokeWidth={2}
                          />
                        ))}
                      </AreaChart>
                    ) : (
                      <BarChart data={report.chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#DCE3F2" vertical={false} />
                        <XAxis
                          dataKey={xKey}
                          interval={report.chartData.length <= 7 ? 0 : 'preserveEnd'}
                          tick={{ fontSize: 11, fill: '#526082' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={!hasOnlyIntegerChartValues}
                          tick={{ fontSize: 12, fill: '#526082' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '10px',
                            border: '1px solid #DCE3F2',
                            fontSize: '12px',
                          }}
                        />
                        {report.chartBars.map((bar) => (
                          <Bar
                            key={bar.key}
                            dataKey={bar.key}
                            name={bar.name}
                            fill={bar.color}
                            radius={[6, 6, 0, 0]}
                          />
                        ))}
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                )}
              </div>

              {/* Gráfico compacto e exato exclusivo para impressão (nunca vaza nem corta rodapé) */}
              <div className="ld-print-only w-full min-w-0">
                {report.chartData.length === 0 ? (
                  <p className="text-[0.74rem] text-[#7C88A8] py-3 text-center">
                    Sem dados gráficos neste período.
                  </p>
                ) : (
                  <div className="space-y-2 pt-1 w-full min-w-0">
                    {report.chartData.slice(0, 12).map((row, rIdx) => {
                      const label = String(row[xKey] ?? '').trim() || 'Não informado';
                      return (
                        <div
                          key={`${label}-${rIdx}`}
                          className="grid grid-cols-[160px_minmax(0,1fr)] items-center gap-3 w-full"
                        >
                          <span className="text-[0.72rem] font-semibold text-[#0E1A3B] leading-snug break-words min-w-0">
                            {label}
                          </span>
                          <div className="space-y-1 min-w-0 w-full">
                            {report.chartBars.map((bar) => {
                              const rawVal = Number(row[bar.key] ?? 0);
                              const pct = Math.max(
                                rawVal === 0 ? 0 : 2,
                                Math.min(100, (Math.abs(rawVal) / maxPrintChartValue) * 100)
                              );
                              return (
                                <div key={bar.key} className="flex items-center gap-2.5 min-w-0 w-full">
                                  <div className="flex-1 min-w-0 h-3 rounded bg-[#F1F5FC] overflow-hidden ld-print-bar-track">
                                    <div
                                      className="h-full rounded ld-print-bar-fill"
                                      style={{ width: `${pct}%`, backgroundColor: bar.color }}
                                    />
                                  </div>
                                  <span className="text-[0.72rem] font-bold text-[#0E1A3B] ld-tabular min-w-[3.5rem] text-right shrink-0">
                                    {hasOnlyIntegerChartValues ? String(rawVal) : rawVal.toLocaleString('pt-BR')}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </UiCard>

            <UiCard className="col-span-7 min-h-0 flex flex-col p-3.5 overflow-hidden ld-print-expand ld-report-print-card ld-report-print-table-card">
              <div className="flex items-center justify-between mb-2 shrink-0">
                <h3 className="text-[0.82rem] font-bold text-[#0E1A3B]">
                  Detalhamento analítico
                </h3>
                <span className="text-[0.72rem] text-[#526082] ld-tabular">
                  {report.rows.length} linha(s)
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-x-auto ld-print-expand">
                <table className="w-full text-left border-collapse ld-report-print-table">
                  <thead>
                    <tr className="border-b border-[#DCE3F2] text-[0.68rem] font-bold uppercase tracking-wider text-[#526082]">
                      {report.columns.map((col) => (
                        <th
                          key={col}
                          className={`py-2 pr-3 ${
                            isCompactPrintHeader(col) ? 'whitespace-nowrap ld-print-nowrap' : 'whitespace-nowrap'
                          }`}
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5FC] text-[0.76rem] text-[#0E1A3B]">
                    {report.rows.map((row, idx) => {
                      const onCurrentPage = idx >= pageStartIdx && idx < pageEndIdx;
                      return (
                        <tr
                          key={idx}
                          className={`hover:bg-[#F5F8FE] ld-print-keep ${onCurrentPage ? '' : 'hidden print:table-row'}`}
                        >
                          {row.map((cell, cIdx) => {
                            const compact = isCompactPrintCell(cell);
                            return (
                              <td
                                key={cIdx}
                                className={`py-2.5 pr-3 ${
                                  compact ? 'whitespace-nowrap ld-print-nowrap ld-tabular' : 'whitespace-nowrap ld-print-wrap'
                                } ${cIdx === 0 ? 'font-semibold' : ''}`}
                              >
                                {cell}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="pt-2.5 border-t border-[#DCE3F2] shrink-0 ld-no-print">
                <UiPagination
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={report.rows.length}
                  onChange={setPage}
                />
              </div>
            </UiCard>
          </div>
        </div>
      </div>

      {printFooter.trim() && (
        <p className="ld-print-only ld-report-print-footer text-[0.68rem] text-[#526082] border-t border-[#DCE3F2] pt-2 text-center whitespace-pre-line">
          {printFooter}
        </p>
      )}
    </div>
  );
};
