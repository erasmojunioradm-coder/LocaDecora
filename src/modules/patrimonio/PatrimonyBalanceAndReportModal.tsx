import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  FileCheck2,
  FileDown,
  Lock,
  Printer,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { UiButton, UiCard, UiModal } from '../../shared/ui';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import { formatDateBR, todayLocal } from '../../shared/utils/dates';
import { formatBRL } from '../../shared/utils/money';
import {
  exportCurrentViewAsPdf,
  formatPdfExportFeedback,
  printCurrentViewWithTitle,
} from '../../shared/utils/printDocument';
import { useAccessStore } from '../acesso/accessStore';
import {
  computeInternalAssetDepreciation,
  INTERNAL_ASSET_CATEGORY_META,
  type InternalPatrimonyAsset,
} from './internalAssetsStore';
import type { EnterpriseBalanceSheet, PatrimonyOverview } from './patrimonyEngine';

export const PatrimonyBalanceTab: React.FC<{
  balanceSheet: EnterpriseBalanceSheet;
  canViewCosts: boolean;
  canViewFinance: boolean;
  onOpenReport: () => void;
  onGoToInternalAssets: () => void;
}> = ({
  balanceSheet,
  canViewCosts,
  canViewFinance,
  onOpenReport,
  onGoToInternalAssets,
}) => {
  const canSeeFullBalance = canViewCosts && canViewFinance;

  if (!canSeeFullBalance) {
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        <UiCard className="max-w-lg p-6 text-center flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-[1rem] font-bold text-[#0E1A3B]">
            Acesso restrito ao Balanço Patrimonial
          </h2>
          <p className="text-[0.76rem] text-[#526082]">
            O cálculo de Patrimônio Líquido combina custos de aquisição, saldos de caixa, contas a
            receber, dívidas e cauções custodiadas. Solicite ao Administrador as permissões de{' '}
            <strong>Custos e lucro</strong> e <strong>Financeiro</strong>.
          </p>
        </UiCard>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-3 ld-print-expand">
      {/* 4 cards principais da equação patrimonial */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 ld-print-grid-2">
        <UiCard className="px-4 py-3 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">BENS (Ativo Imobilizado)</p>
          <p className="text-[1.15rem] font-extrabold text-[#163BB8] ld-tabular">
            {formatBRL(balanceSheet.totalGoodsCurrentCents)}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            Aquisição: {formatBRL(balanceSheet.totalGoodsPurchaseCents)}
          </p>
        </UiCard>

        <UiCard className="px-4 py-3 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">DIREITOS (Caixa + Receber)</p>
          <p className="text-[1.15rem] font-extrabold text-[#15803D] ld-tabular">
            {formatBRL(balanceSheet.totalRightsCents)}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            Caixa: {formatBRL(balanceSheet.cashAndBankCents)} · Receber:{' '}
            {formatBRL(balanceSheet.receivablesOpenCents)}
          </p>
        </UiCard>

        <UiCard className="px-4 py-3 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">OBRIGAÇÕES (Passivos)</p>
          <p className="text-[1.15rem] font-extrabold text-[#B91C1C] ld-tabular">
            {formatBRL(balanceSheet.totalObligationsCents)}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            Comprometimento: {balanceSheet.debtToGoodsPct}% dos bens atuais
          </p>
        </UiCard>

        <UiCard className="px-4 py-3 ld-print-keep border-[#C7D4F5] bg-[#F5F8FF]">
          <p className="text-[0.68rem] font-bold text-[#163BB8]">PATRIMÔNIO LÍQUIDO REAL</p>
          <p
            className={`text-[1.15rem] font-extrabold ld-tabular ${
              balanceSheet.netWorthCents >= 0 ? 'text-[#0E1A3B]' : 'text-[#B91C1C]'
            }`}
          >
            {formatBRL(balanceSheet.netWorthCents)}
          </p>
          <p className="text-[0.68rem] text-[#526082] ld-tabular">
            Liquidez imediata: {formatBRL(balanceSheet.quickLiquidityCents)}
          </p>
        </UiCard>
      </div>

      {/* Fórmula contábil visual */}
      <UiCard className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white ld-print-keep">
        <div className="flex flex-wrap items-center gap-2 text-[0.76rem] text-[#0E1A3B]">
          <Scale className="w-4 h-4 text-[#163BB8] shrink-0" />
          <span className="font-bold">Equação Patrimonial:</span>
          <span className="ld-tabular font-semibold text-[#163BB8]">
            Bens {formatBRL(balanceSheet.totalGoodsCurrentCents)}
          </span>
          <span>+</span>
          <span className="ld-tabular font-semibold text-[#15803D]">
            Direitos {formatBRL(balanceSheet.totalRightsCents)}
          </span>
          <span>−</span>
          <span className="ld-tabular font-semibold text-[#B91C1C]">
            Obrigações {formatBRL(balanceSheet.totalObligationsCents)}
          </span>
          <span>=</span>
          <span className="ld-tabular font-extrabold text-[#0E1A3B]">
            {formatBRL(balanceSheet.netWorthCents)}
          </span>
        </div>

        <UiButton size="sm" variant="gold" onClick={onOpenReport} className="ld-no-print">
          <FileCheck2 className="w-3.5 h-3.5" />
          Gerar Laudo Oficial
        </UiButton>
      </UiCard>

      {/* Detalhamento em 3 colunas: Bens / Direitos / Obrigações */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 ld-print-grid-3">
        <UiCard className="p-4 space-y-2.5 ld-print-keep">
          <div className="flex items-center justify-between gap-2 border-b border-[#EEF2FA] pb-2">
            <h3 className="text-[0.84rem] font-bold text-[#163BB8]">Bens (Ativo Imobilizado)</h3>
            <span className="text-[0.74rem] font-extrabold text-[#163BB8] ld-tabular">
              {formatBRL(balanceSheet.totalGoodsCurrentCents)}
            </span>
          </div>

          <div className="space-y-2 text-[0.74rem]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-[#0E1A3B]">Acervo para locação (depreciado)</p>
                <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
                  Custo: {formatBRL(balanceSheet.rentalInventoryCostCents)} · Reposição:{' '}
                  {formatBRL(balanceSheet.rentalInventoryReplacementCents)}
                </p>
              </div>
              <span className="font-bold text-[#0E1A3B] ld-tabular">
                {formatBRL(balanceSheet.rentalInventoryDepreciatedCents)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5FC]">
              <div>
                <p className="font-semibold text-[#0E1A3B]">
                  Bens internos ({balanceSheet.internalAssetsActiveCount} ativos)
                </p>
                <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
                  Aquisição: {formatBRL(balanceSheet.internalAssetsPurchaseCents)}
                </p>
              </div>
              <span className="font-bold text-[#0E1A3B] ld-tabular">
                {formatBRL(balanceSheet.internalAssetsDepreciatedCents)}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-[#EEF2FA] ld-no-print">
            <button
              type="button"
              onClick={onGoToInternalAssets}
              className="inline-flex items-center gap-1 text-[0.72rem] font-semibold text-[#163BB8] hover:underline cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" />
              Gerenciar bens internos (frota, TI, galpão)
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </UiCard>

        <UiCard className="p-4 space-y-2.5 ld-print-keep">
          <div className="flex items-center justify-between gap-2 border-b border-[#EEF2FA] pb-2">
            <h3 className="text-[0.84rem] font-bold text-[#15803D]">Direitos (Ativo Circulante)</h3>
            <span className="text-[0.74rem] font-extrabold text-[#15803D] ld-tabular">
              {formatBRL(balanceSheet.totalRightsCents)}
            </span>
          </div>

          <div className="space-y-2 text-[0.74rem]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-[#0E1A3B]">Saldo em Caixas e Bancos</p>
                <p className="text-[0.68rem] text-[#7C88A8]">
                  Soma das contas financeiras ativas
                </p>
              </div>
              <span className="font-bold text-[#0E1A3B] ld-tabular">
                {formatBRL(balanceSheet.cashAndBankCents)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5FC]">
              <div>
                <p className="font-semibold text-[#0E1A3B]">Contas a Receber em aberto</p>
                <p className="text-[0.68rem] text-[#7C88A8]">
                  Contratos, aditivos, fiado PDV e avulsos
                </p>
              </div>
              <span className="font-bold text-[#0E1A3B] ld-tabular">
                {formatBRL(balanceSheet.receivablesOpenCents)}
              </span>
            </div>
          </div>
        </UiCard>

        <UiCard className="p-4 space-y-2.5 ld-print-keep">
          <div className="flex items-center justify-between gap-2 border-b border-[#EEF2FA] pb-2">
            <h3 className="text-[0.84rem] font-bold text-[#B91C1C]">Obrigações (Passivos)</h3>
            <span className="text-[0.74rem] font-extrabold text-[#B91C1C] ld-tabular">
              {formatBRL(balanceSheet.totalObligationsCents)}
            </span>
          </div>

          <div className="space-y-2 text-[0.74rem]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-[#0E1A3B]">Contas a Pagar em aberto</p>
                <p className="text-[0.68rem] text-[#7C88A8]">Despesas, fornecedores e compras</p>
              </div>
              <span className="font-bold text-[#B91C1C] ld-tabular">
                {formatBRL(balanceSheet.payablesOpenCents)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5FC]">
              <div>
                <p className="font-semibold text-[#0E1A3B]">Financiamento de bens internos</p>
                <p className="text-[0.68rem] text-[#7C88A8]">Parcelas restantes de veículos/máquinas</p>
              </div>
              <span className="font-bold text-[#B91C1C] ld-tabular">
                {formatBRL(balanceSheet.internalAssetsFinancedDebtCents)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5FC]">
              <div>
                <p className="font-semibold text-[#0E1A3B]">Cauções retidas de clientes</p>
                <p className="text-[0.68rem] text-[#7C88A8]">
                  Valores sob custódia sujeitos a devolução
                </p>
              </div>
              <span className="font-bold text-[#B91C1C] ld-tabular">
                {formatBRL(balanceSheet.retainedDepositsCents)}
              </span>
            </div>
          </div>
        </UiCard>
      </div>

      {/* Alertas de garantia e seguro vencendo */}
      {balanceSheet.expiringAlerts.length > 0 && (
        <UiCard className="p-4 border-[#FDE68A] bg-[#FFFBEB] space-y-2 ld-print-keep">
          <div className="flex items-center gap-2 text-[#92400E] text-[0.8rem] font-bold">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Alertas de Seguro e Garantia ({balanceSheet.expiringAlerts.length} vencendo até 30
              dias ou vencido)
            </span>
          </div>
          <div className="divide-y divide-[#FDE68A]">
            {balanceSheet.expiringAlerts.map((alert) => (
              <div
                key={`${alert.assetId}-${alert.kind}`}
                className="py-1.5 flex items-center justify-between gap-2 text-[0.74rem] text-[#78350F]"
              >
                <div>
                  <span className="font-mono font-bold mr-1.5">{alert.assetCode}</span>
                  <span className="font-semibold">{alert.assetName}</span>
                  <span className="ml-2 text-[0.7rem]">
                    ({alert.kind === 'seguro' ? 'Apólice de Seguro' : 'Garantia'})
                  </span>
                </div>
                <span className="font-bold ld-tabular">
                  {alert.daysRemaining < 0
                    ? `Vencido há ${Math.abs(alert.daysRemaining)}d (${formatDateBR(alert.dueDate)})`
                    : alert.daysRemaining === 0
                    ? `Vence hoje (${formatDateBR(alert.dueDate)})`
                    : `Vence em ${alert.daysRemaining}d (${formatDateBR(alert.dueDate)})`}
                </span>
              </div>
            ))}
          </div>
        </UiCard>
      )}
    </div>
  );
};

export const PatrimonyOfficialReportModal: React.FC<{
  open: boolean;
  onClose: () => void;
  overview: PatrimonyOverview;
  balanceSheet: EnterpriseBalanceSheet;
  internalAssets: InternalPatrimonyAsset[];
  actorName: string;
  canViewCosts: boolean;
  canViewFinance: boolean;
}> = ({
  open,
  onClose,
  overview,
  balanceSheet,
  internalAssets,
  actorName,
  canViewCosts,
  canViewFinance,
}) => {
  const company = useAccessStore((s) => s.company);
  const printHeader = useAccessStore((s) => s.printHeader);
  const printFooter = useAccessStore((s) => s.printFooter);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<{
    message: string;
    tone: 'info' | 'success' | 'warning';
  } | null>(null);

  const todayIso = todayLocal();
  const companyDisplayName = resolveCompanyDisplayName(company.nomeFantasia);
  const safeLogoUrl = getSafeCompanyLogoUrl(company.logoDataUrl);
  const canShowBalance = canViewCosts && canViewFinance;

  const categorySummary = useMemo(() => {
    const map = new Map<
      string,
      {
        categoryName: string;
        itemsCount: number;
        totalQty: number;
        costCents: number;
        depreciatedCents: number;
        replacementCents: number;
      }
    >();
    for (const row of overview.productRows) {
      const curr = map.get(row.categoriaNome) ?? {
        categoryName: row.categoriaNome,
        itemsCount: 0,
        totalQty: 0,
        costCents: 0,
        depreciatedCents: 0,
        replacementCents: 0,
      };
      curr.itemsCount += 1;
      curr.totalQty += row.estoqueTotal;
      curr.costCents += row.costTotalCents;
      curr.depreciatedCents += row.depreciatedTotalCents;
      curr.replacementCents += row.replacementTotalCents;
      map.set(row.categoriaNome, curr);
    }
    return [...map.values()].sort((a, b) => b.replacementCents - a.replacementCents);
  }, [overview.productRows]);

  const activeInternalAssets = useMemo(
    () => internalAssets.filter((a) => a.status === 'ativo' || a.status === 'manutencao'),
    [internalAssets]
  );

  if (!open) return null;

  return (
    <UiModal
      open={open}
      onClose={onClose}
      title="Laudo Oficial de Inventário Patrimonial"
      subtitle="Documento formal consolidado para contador, seguradora e fechamento anual."
      maxWidthClass="max-w-[56rem]"
      hideHeaderOnPrint
    >
      <div className="space-y-4 ld-print-expand">
        {/* Barra superior de ações */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#DCE3F2] ld-no-print">
          <p className="text-[0.74rem] text-[#526082]">
            Inclui inventário de acervo por categoria, imobilizado interno, valor segurado e termo de responsabilidade.
          </p>
          <div className="flex items-center gap-2">
            <UiButton
              size="sm"
              variant="outline"
              onClick={() =>
                printCurrentViewWithTitle(`Laudo_Patrimonial_${todayIso}`, 'a4-portrait')
              }
            >
              <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
              Imprimir Laudo
            </UiButton>
            <UiButton
              size="sm"
              variant="gold"
              disabled={exportingPdf}
              onClick={() => {
                if (exportingPdf) return;
                setExportingPdf(true);
                setPdfFeedback(null);
                void exportCurrentViewAsPdf(`Laudo_Patrimonial_${todayIso}`, 'a4-portrait')
                  .then((res) => {
                    const fb = formatPdfExportFeedback(res);
                    if (fb) setPdfFeedback(fb);
                  })
                  .finally(() => setExportingPdf(false));
              }}
            >
              <FileDown className="w-3.5 h-3.5" />
              {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
            </UiButton>
          </div>
        </div>

        {pdfFeedback && (
          <p
            className={`text-[0.74rem] font-medium px-3 py-1.5 rounded-lg border ld-no-print ${
              pdfFeedback.tone === 'success'
                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                : pdfFeedback.tone === 'warning'
                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                : 'bg-[#EEF4FF] border-[#C7D7FE] text-[#1E3A8A]'
            }`}
          >
            {pdfFeedback.message}
          </p>
        )}

        {/* Corpo oficial do Laudo (tela + impressão A4) */}
        <div className="rounded-xl border border-[#DCE3F2] bg-white p-5 space-y-4 ld-print-expand">
          {/* Cabeçalho institucional */}
          <div className="border-b-2 border-[#163BB8] pb-3 flex items-start justify-between gap-4 ld-print-flex-row">
            <div className="flex items-start gap-3 min-w-0">
              {safeLogoUrl && (
                <img
                  src={safeLogoUrl}
                  alt={companyDisplayName}
                  className="h-12 max-w-[140px] object-contain shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="font-serif text-[1.15rem] font-bold text-[#0E1A3B]">
                  {companyDisplayName}
                </p>
                {company.razaoSocial && (
                  <p className="text-[0.72rem] text-[#526082]">
                    {company.razaoSocial}
                    {company.documento ? ` · CPF/CNPJ: ${company.documento}` : ''}
                  </p>
                )}
                {company.endereco && (
                  <p className="text-[0.7rem] text-[#526082]">
                    {company.endereco}
                    {company.cidade ? ` · ${company.cidade}` : ''}
                  </p>
                )}
                {printHeader.trim() && (
                  <p className="text-[0.68rem] text-[#163BB8] font-semibold whitespace-pre-line">
                    {printHeader}
                  </p>
                )}
              </div>
            </div>

            <div className="text-right shrink-0 ld-print-text-right">
              <p className="text-[0.78rem] font-extrabold text-[#163BB8] uppercase">
                Laudo Oficial de Inventário Patrimonial
              </p>
              <p className="text-[0.72rem] text-[#0E1A3B] ld-tabular">
                Data-base: <strong>{formatDateBR(todayIso)}</strong>
              </p>
              <p className="text-[0.68rem] text-[#526082]">Emitido por: {actorName}</p>
            </div>
          </div>

          {/* Quadro resumo para Seguradora & Contador */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 ld-print-grid-2">
            <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] p-2.5 ld-print-keep">
              <p className="text-[0.68rem] text-[#526082] font-semibold">
                Valor Segurado (Reposição)
              </p>
              <p className="text-[0.95rem] font-extrabold text-[#163BB8] ld-tabular">
                {formatBRL(overview.totalReplacementCents)}
              </p>
            </div>
            <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] p-2.5 ld-print-keep">
              <p className="text-[0.68rem] text-[#526082] font-semibold">Acervo Físico Total</p>
              <p className="text-[0.95rem] font-extrabold text-[#0E1A3B] ld-tabular">
                {overview.totalQuantity} peças ({overview.unitCounts.total} etiq.)
              </p>
            </div>
            <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] p-2.5 ld-print-keep">
              <p className="text-[0.68rem] text-[#526082] font-semibold">
                Bens de Aquisição (Total)
              </p>
              <p className="text-[0.95rem] font-extrabold text-[#0E1A3B] ld-tabular">
                {canViewCosts ? formatBRL(balanceSheet.totalGoodsPurchaseCents) : 'Acesso restrito'}
              </p>
            </div>
            <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] p-2.5 ld-print-keep">
              <p className="text-[0.68rem] text-[#526082] font-semibold">
                Valor Contábil Depreciado
              </p>
              <p className="text-[0.95rem] font-extrabold text-[#15803D] ld-tabular">
                {canViewCosts ? formatBRL(balanceSheet.totalGoodsCurrentCents) : 'Acesso restrito'}
              </p>
            </div>
          </div>

          {/* Seção 1: Resumo do Acervo por Categoria */}
          <div className="space-y-1.5">
            <h3 className="text-[0.8rem] font-bold text-[#0E1A3B] uppercase">
              1. Inventário do Acervo de Locação por Categoria
            </h3>
            <table className="w-full text-left border-collapse text-[0.72rem] border border-[#DCE3F2]">
              <thead>
                <tr className="bg-[#F5F8FE] border-b border-[#DCE3F2] text-[#526082] uppercase text-[0.68rem]">
                  <th className="py-1.5 px-2.5">Categoria</th>
                  <th className="py-1.5 px-2.5 text-right ld-print-nowrap">Itens</th>
                  <th className="py-1.5 px-2.5 text-right ld-print-nowrap">Qtd Física</th>
                  {canViewCosts && (
                    <>
                      <th className="py-1.5 px-2.5 text-right ld-print-nowrap">Custo Aquisição</th>
                      <th className="py-1.5 px-2.5 text-right ld-print-nowrap">Depreciado Atual</th>
                    </>
                  )}
                  <th className="py-1.5 px-2.5 text-right ld-print-nowrap">Valor Segurado / Reposição</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2FA]">
                {categorySummary.map((cat) => (
                  <tr key={cat.categoryName} className="ld-print-keep">
                    <td className="py-1.5 px-2.5 font-semibold text-[#0E1A3B]">
                      {cat.categoryName}
                    </td>
                    <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">{cat.itemsCount}</td>
                    <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">{cat.totalQty}</td>
                    {canViewCosts && (
                      <>
                        <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">
                          {formatBRL(cat.costCents)}
                        </td>
                        <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">
                          {formatBRL(cat.depreciatedCents)}
                        </td>
                      </>
                    )}
                    <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap font-semibold text-[#163BB8]">
                      {formatBRL(cat.replacementCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#F8FAFE] border-t-2 border-[#DCE3F2] font-bold text-[#0E1A3B] ld-print-keep">
                  <td className="py-1.5 px-2.5">TOTAL DO ACERVO</td>
                  <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">
                    {overview.productRows.length}
                  </td>
                  <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">
                    {overview.totalQuantity}
                  </td>
                  {canViewCosts && (
                    <>
                      <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">
                        {formatBRL(overview.totalPurchaseCostCents)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">
                        {formatBRL(overview.totalDepreciatedCostCents)}
                      </td>
                    </>
                  )}
                  <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap text-[#163BB8]">
                    {formatBRL(overview.totalReplacementCents)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Seção 2: Bens de Uso Interno */}
          <div className="space-y-1.5">
            <h3 className="text-[0.8rem] font-bold text-[#0E1A3B] uppercase">
              2. Relação de Bens de Uso Interno (Imobilizado Operacional)
            </h3>
            {activeInternalAssets.length === 0 ? (
              <p className="text-[0.72rem] text-[#526082] border border-[#DCE3F2] rounded-lg px-3 py-2 bg-[#F8FAFE]">
                Nenhum bem de uso interno ativo cadastrado até a data-base deste laudo.
              </p>
            ) : (
              <table className="w-full text-left border-collapse text-[0.72rem] border border-[#DCE3F2]">
                <thead>
                  <tr className="bg-[#F5F8FE] border-b border-[#DCE3F2] text-[#526082] uppercase text-[0.68rem]">
                    <th className="py-1.5 px-2.5 ld-print-nowrap">Código</th>
                    <th className="py-1.5 px-2.5">Descrição</th>
                    <th className="py-1.5 px-2.5">Categoria</th>
                    <th className="py-1.5 px-2.5">NF / Série</th>
                    {canViewCosts && (
                      <>
                        <th className="py-1.5 px-2.5 text-right ld-print-nowrap">Aquisição</th>
                        <th className="py-1.5 px-2.5 text-right ld-print-nowrap">Depreciado</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2FA]">
                  {activeInternalAssets.map((a) => {
                    const dep = computeInternalAssetDepreciation(a, todayIso);
                    return (
                      <tr key={a.id} className="ld-print-keep">
                        <td className="py-1.5 px-2.5 font-mono font-bold text-[#163BB8] ld-print-nowrap">
                          {a.codigo}
                        </td>
                        <td className="py-1.5 px-2.5 font-semibold text-[#0E1A3B]">{a.nome}</td>
                        <td className="py-1.5 px-2.5 text-[#526082]">
                          {INTERNAL_ASSET_CATEGORY_META[a.categoria].label}
                        </td>
                        <td className="py-1.5 px-2.5 text-[#526082]">
                          {[a.notaFiscal && `NF ${a.notaFiscal}`, a.numeroSerie]
                            .filter(Boolean)
                            .join(' · ') || '-'}
                        </td>
                        {canViewCosts && (
                          <>
                            <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap">
                              {formatBRL(a.valorCompraCents)}
                            </td>
                            <td className="py-1.5 px-2.5 text-right ld-tabular ld-print-nowrap font-semibold">
                              {formatBRL(dep.depreciatedCents)}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Seção 3: Síntese Contábil (apenas com permissão de custos + financeiro) */}
          {canShowBalance && (
            <div className="space-y-1.5 ld-print-keep">
              <h3 className="text-[0.8rem] font-bold text-[#0E1A3B] uppercase">
                3. Síntese Contábil do Patrimônio Líquido
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[0.72rem] border border-[#DCE3F2] rounded-lg p-3 bg-[#F8FAFE] ld-print-grid-2">
                <div>
                  <span className="text-[#526082] block">Total de Bens (Depreciado)</span>
                  <strong className="text-[#163BB8] ld-tabular">
                    {formatBRL(balanceSheet.totalGoodsCurrentCents)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#526082] block">Direitos (Caixa + A Receber)</span>
                  <strong className="text-[#15803D] ld-tabular">
                    {formatBRL(balanceSheet.totalRightsCents)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#526082] block">Obrigações (Pagar + Financ. + Cauções)</span>
                  <strong className="text-[#B91C1C] ld-tabular">
                    {formatBRL(balanceSheet.totalObligationsCents)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#0E1A3B] font-semibold block">Patrimônio Líquido Real</span>
                  <strong className="text-[0.84rem] text-[#0E1A3B] ld-tabular">
                    {formatBRL(balanceSheet.netWorthCents)}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* Termo e Assinaturas */}
          <div className="pt-4 space-y-6 ld-print-keep">
            <p className="text-[0.7rem] text-[#526082]">
              Declaramos para fins contábeis, gerenciais e de cobertura securitária que os quantitativos e
              valores acima refletem o levantamento patrimonial registrado nesta data-base.
            </p>
            <div className="grid grid-cols-2 gap-8 pt-4 text-center text-[0.72rem] text-[#526082]">
              <div>
                <div className="border-t border-[#0E1A3B] pt-1 font-semibold text-[#0E1A3B]">
                  Proprietário / Administração ({companyDisplayName})
                </div>
                <span>Assinatura e Carimbo · Data: ____/____/______</span>
              </div>
              <div>
                <div className="border-t border-[#0E1A3B] pt-1 font-semibold text-[#0E1A3B]">
                  Responsável pelo Inventário ({actorName})
                </div>
                <span>Conferência Física · Doc.: __________</span>
              </div>
            </div>
            {printFooter.trim() && (
              <p className="text-center text-[0.68rem] text-[#526082] border-t border-[#DCE3F2] pt-2 whitespace-pre-line">
                {printFooter}
              </p>
            )}
          </div>
        </div>
      </div>
    </UiModal>
  );
};
