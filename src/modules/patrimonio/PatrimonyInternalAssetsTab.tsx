import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Edit3,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  ScanBarcode,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import { requestConfirmDelete } from '../../components/ui/ConfirmDialog';
import { UiButton, UiCard, UiModal, UiStatusTag } from '../../shared/ui';
import { formatDateBR, parseLocalDateToUtcMs, todayLocal } from '../../shared/utils/dates';
import { formatBRL, parseBRLToCents } from '../../shared/utils/money';
import { printCurrentViewWithTitle } from '../../shared/utils/printDocument';
import { useAccessStore } from '../acesso/accessStore';
import {
  computeInternalAssetDepreciation,
  INTERNAL_ASSET_CATEGORY_META,
  suggestNextInternalAssetCode,
  usePatrimonyAssetsStore,
  type InternalAssetCategory,
  type InternalAssetStatus,
  type InternalPatrimonyAsset,
} from './internalAssetsStore';
import { UnitQrCodeSvg } from './PatrimonyModals';

const INTERNAL_STATUS_META: Record<
  InternalAssetStatus,
  { label: string; bg: string; color: string }
> = {
  ativo: { label: 'Ativo em uso', bg: '#E7F8EE', color: '#15803D' },
  manutencao: { label: 'Em manutenção', bg: '#FEF3C7', color: '#B45309' },
  vendido: { label: 'Vendido', bg: '#DBEAFE', color: '#1D4ED8' },
  baixado: { label: 'Baixado', bg: '#FEE2E2', color: '#B91C1C' },
};

function getDaysUntil(isoDate: string | null, todayIso: string): number | null {
  if (!isoDate) return null;
  return Math.round((parseLocalDateToUtcMs(isoDate) - parseLocalDateToUtcMs(todayIso)) / 86_400_000);
}

export const PatrimonyInternalAssetsTab: React.FC<{
  actorName: string;
  searchQuery: string;
  canViewCosts: boolean;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
  assets?: InternalPatrimonyAsset[];
}> = ({ actorName, searchQuery, canViewCosts, onNotify, assets: assetsProp }) => {
  const todayIso = todayLocal();
  const storeAssets = usePatrimonyAssetsStore((s) => s.assets);
  const assets = assetsProp ?? storeAssets;
  const saveAsset = usePatrimonyAssetsStore((s) => s.saveAsset);
  const updateAssetStatus = usePatrimonyAssetsStore((s) => s.updateAssetStatus);
  const scanInternalAsset = usePatrimonyAssetsStore((s) => s.scanInternalAsset);
  const removeAsset = usePatrimonyAssetsStore((s) => s.removeAsset);
  const logAudit = useAccessStore((s) => s.logAudit);

  const [categoryFilter, setCategoryFilter] = useState<'todas' | InternalAssetCategory>('todas');
  const [statusFilter, setStatusFilter] = useState<'todos' | InternalAssetStatus>('todos');
  const [showLabelsView, setShowLabelsView] = useState(false);
  const [scanInput, setScanInput] = useState('');
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  // Modal de cadastro/edição
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [codigo, setCodigo] = useState('');
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState<InternalAssetCategory>('informatica');
  const [numeroSerie, setNumeroSerie] = useState('');
  const [localizacao, setLocalizacao] = useState('');
  const [responsavel, setResponsavel] = useState(actorName);
  const [dataCompra, setDataCompra] = useState(todayIso);
  const [notaFiscal, setNotaFiscal] = useState('');
  const [valorCompraTxt, setValorCompraTxt] = useState('0,00');
  const [vidaUtilMeses, setVidaUtilMeses] = useState(36);
  const [saldoFinanciadoTxt, setSaldoFinanciadoTxt] = useState('0,00');
  const [garantiaAte, setGarantiaAte] = useState('');
  const [seguroApolice, setSeguroApolice] = useState('');
  const [seguroVencimento, setSeguroVencimento] = useState('');
  const [observacao, setObservacao] = useState('');

  // Modal de venda do bem
  const [sellTarget, setSellTarget] = useState<InternalPatrimonyAsset | null>(null);
  const [sellValueTxt, setSellValueTxt] = useState('0,00');
  const [sellNote, setSellNote] = useState('');

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (categoryFilter !== 'todas' && a.categoria !== categoryFilter) return false;
      if (statusFilter !== 'todos' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.codigo.toLowerCase().includes(q) ||
        a.nome.toLowerCase().includes(q) ||
        a.numeroPatrimonio.toLowerCase().includes(q) ||
        a.codigoBarras.toLowerCase().includes(q) ||
        a.numeroSerie.toLowerCase().includes(q) ||
        a.localizacao.toLowerCase().includes(q) ||
        a.responsavel.toLowerCase().includes(q)
      );
    });
  }, [assets, categoryFilter, statusFilter, searchQuery]);

  const summary = useMemo(() => {
    let activeCount = 0;
    let totalPurchaseCents = 0;
    let totalDepreciatedCents = 0;
    let totalDebtCents = 0;
    let expiringCount = 0;

    for (const a of assets) {
      if (a.status === 'ativo' || a.status === 'manutencao') {
        activeCount += 1;
        totalPurchaseCents += Math.max(0, a.valorCompraCents);
        totalDepreciatedCents += computeInternalAssetDepreciation(a, todayIso).depreciatedCents;
        totalDebtCents += Math.max(0, a.saldoFinanciadoCents);
        const sDays = getDaysUntil(a.seguroVencimento, todayIso);
        const gDays = getDaysUntil(a.garantiaAte, todayIso);
        if ((sDays !== null && sDays <= 30) || (gDays !== null && gDays <= 30)) {
          expiringCount += 1;
        }
      }
    }
    return {
      activeCount,
      totalPurchaseCents,
      totalDepreciatedCents,
      totalDebtCents,
      expiringCount,
    };
  }, [assets, todayIso]);

  const openCreateModal = () => {
    setEditingId(undefined);
    setCodigo(suggestNextInternalAssetCode(assets));
    setNome('');
    setCategoria('informatica');
    setNumeroSerie('');
    setLocalizacao('');
    setResponsavel(actorName);
    setDataCompra(todayIso);
    setNotaFiscal('');
    setValorCompraTxt('0,00');
    setVidaUtilMeses(INTERNAL_ASSET_CATEGORY_META.informatica.defaultLifeMonths);
    setSaldoFinanciadoTxt('0,00');
    setGarantiaAte('');
    setSeguroApolice('');
    setSeguroVencimento('');
    setObservacao('');
    setFormOpen(true);
  };

  const openEditModal = (asset: InternalPatrimonyAsset) => {
    setEditingId(asset.id);
    setCodigo(asset.codigo);
    setNome(asset.nome);
    setCategoria(asset.categoria);
    setNumeroSerie(asset.numeroSerie);
    setLocalizacao(asset.localizacao);
    setResponsavel(asset.responsavel);
    setDataCompra(asset.dataCompra);
    setNotaFiscal(asset.notaFiscal);
    setValorCompraTxt(formatBRL(asset.valorCompraCents, { withSymbol: false }));
    setVidaUtilMeses(asset.vidaUtilMeses);
    setSaldoFinanciadoTxt(formatBRL(asset.saldoFinanciadoCents, { withSymbol: false }));
    setGarantiaAte(asset.garantiaAte ?? '');
    setSeguroApolice(asset.seguroApolice);
    setSeguroVencimento(asset.seguroVencimento ?? '');
    setObservacao(asset.observacao);
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      onNotify('Informe o nome ou descrição do bem interno.', 'warning');
      return;
    }
    const existing = editingId ? assets.find((a) => a.id === editingId) : undefined;
    const saved = saveAsset({
      id: editingId,
      codigo: codigo.trim() || undefined,
      nome: nome.trim(),
      categoria,
      numeroSerie: numeroSerie.trim(),
      localizacao: localizacao.trim(),
      responsavel: responsavel.trim() || actorName,
      dataCompra: dataCompra || todayIso,
      notaFiscal: notaFiscal.trim(),
      valorCompraCents: Math.max(0, parseBRLToCents(valorCompraTxt) ?? 0),
      vidaUtilMeses: Math.max(12, Math.round(vidaUtilMeses || 60)),
      saldoFinanciadoCents: Math.max(0, parseBRLToCents(saldoFinanciadoTxt) ?? 0),
      garantiaAte: garantiaAte.trim() || null,
      seguroApolice: seguroApolice.trim(),
      seguroVencimento: seguroVencimento.trim() || null,
      status: existing?.status ?? 'ativo',
      valorVendaCents: existing?.valorVendaCents ?? 0,
      observacao: observacao.trim(),
    });
    logAudit(
      'Patrimônio',
      editingId ? 'Editou bem de uso interno' : 'Cadastrou bem de uso interno',
      `${saved.codigo} · ${saved.nome} por ${actorName}`
    );
    onNotify(
      editingId
        ? `Bem interno ${saved.codigo} atualizado!`
        : `Bem interno ${saved.codigo} cadastrado com etiqueta QR/EAN-13!`,
      'success'
    );
    setFormOpen(false);
  };

  const handleScanInternal = (e: React.FormEvent) => {
    e.preventDefault();
    const q = scanInput.trim();
    if (!q) return;
    const res = scanInternalAsset(q);
    if (!res.found || !res.asset) {
      onNotify(`Nenhum bem interno encontrado para "${q}".`, 'warning');
      return;
    }
    logAudit(
      'Patrimônio',
      'Conferiu bem de uso interno',
      `${res.asset.codigo} (${res.asset.nome}) por ${actorName}`
    );
    onNotify(`Bem conferido: ${res.asset.codigo} · ${res.asset.nome}`, 'success');
    setScanInput('');
    scanInputRef.current?.focus();
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden ld-print-expand">
      {/* KPIs de bens de uso interno */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shrink-0 ld-print-grid-2">
        <UiCard className="px-4 py-2.5 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">Bens Internos Ativos</p>
          <p className="text-[1.05rem] font-extrabold text-[#0E1A3B] ld-tabular">
            {summary.activeCount} ativo(s)
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            {assets.length} bem(ns) cadastrado(s)
          </p>
        </UiCard>

        <UiCard className="px-4 py-2.5 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">Valor de Aquisição (Internos)</p>
          <p className="text-[1.05rem] font-extrabold text-[#163BB8] ld-tabular">
            {canViewCosts ? formatBRL(summary.totalPurchaseCents) : 'Acesso restrito'}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8] ld-tabular">
            {canViewCosts
              ? `Atual depreciado: ${formatBRL(summary.totalDepreciatedCents)}`
              : 'Visível ao gestor'}
          </p>
        </UiCard>

        <UiCard className="px-4 py-2.5 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">Saldo Financiado / Parcelas</p>
          <p className="text-[1.05rem] font-extrabold text-[#B45309] ld-tabular">
            {canViewCosts ? formatBRL(summary.totalDebtCents) : 'Acesso restrito'}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8]">
            Abatido no Patrimônio Líquido
          </p>
        </UiCard>

        <UiCard className="px-4 py-2.5 ld-print-keep">
          <p className="text-[0.68rem] font-semibold text-[#526082]">Seguros e Garantias (30d)</p>
          <p
            className={`text-[1.05rem] font-extrabold ld-tabular ${
              summary.expiringCount > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {summary.expiringCount > 0 ? `${summary.expiringCount} vencendo` : 'Tudo em dia'}
          </p>
          <p className="text-[0.68rem] text-[#7C88A8]">
            Monitoramento de apólices e garantias
          </p>
        </UiCard>
      </div>

      {/* Barra de ações e leitor de etiquetas */}
      <UiCard className="p-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 ld-no-print bg-[#F8FAFE]">
        <form onSubmit={handleScanInternal} className="flex flex-wrap items-center gap-2 flex-1 min-w-[16rem]">
          <div className="flex items-center gap-1.5 text-[0.74rem] font-bold text-[#0E1A3B]">
            <ScanBarcode className="w-4 h-4 text-[#163BB8]" />
            <span>Conferir bem:</span>
          </div>
          <input
            ref={scanInputRef}
            type="text"
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            placeholder="Bipar BEM-001 / EAN-13 / QR"
            className="flex-1 min-w-[11rem] h-8 rounded-lg border border-[#CED8EC] bg-white px-2.5 text-[0.74rem] text-[#0E1A3B] outline-none focus:border-[#163BB8]"
          />
          <UiButton type="submit" size="sm" variant="secondary">
            Bipar
          </UiButton>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar categoria de bem interno"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'todas' | InternalAssetCategory)}
            className="h-8 rounded-lg border border-[#CED8EC] bg-white px-2 text-[0.74rem] text-[#0E1A3B]"
          >
            <option value="todas">Todas as categorias</option>
            {(Object.keys(INTERNAL_ASSET_CATEGORY_META) as InternalAssetCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {INTERNAL_ASSET_CATEGORY_META[cat].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar status de bem interno"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'todos' | InternalAssetStatus)}
            className="h-8 rounded-lg border border-[#CED8EC] bg-white px-2 text-[0.74rem] text-[#0E1A3B]"
          >
            <option value="todos">Todos os status</option>
            <option value="ativo">Ativo em uso</option>
            <option value="manutencao">Em manutenção</option>
            <option value="vendido">Vendido</option>
            <option value="baixado">Baixado</option>
          </select>

          <UiButton
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowLabelsView((v) => !v)}
          >
            <QrCode className="w-3.5 h-3.5 text-[#163BB8]" />
            {showLabelsView ? 'Ver tabela' : 'Etiquetas QR/EAN'}
          </UiButton>

          {showLabelsView && filteredAssets.length > 0 && (
            <UiButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                printCurrentViewWithTitle('Etiquetas_Bens_Internos', 'a4-portrait')
              }
            >
              <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
              Imprimir etiquetas
            </UiButton>
          )}

          <UiButton type="button" size="sm" onClick={openCreateModal}>
            <Plus className="w-3.5 h-3.5" />
            Cadastrar Bem Interno
          </UiButton>
        </div>
      </UiCard>

      {/* Conteúdo principal */}
      {filteredAssets.length === 0 ? (
        <UiCard className="p-8 text-center flex flex-col items-center gap-2.5">
          <Building2 className="w-8 h-8 text-[#7C88A8]" />
          <p className="text-[0.84rem] font-bold text-[#0E1A3B]">
            Nenhum bem de uso interno cadastrado
          </p>
          <p className="text-[0.74rem] text-[#526082] max-w-[34rem]">
            Cadastre veículos da entrega, celulares, computadores, prateleiras do galpão, máquinas e mobiliário
            para compor o Balanço Patrimonial real e acompanhar depreciação, seguro e garantia.
          </p>
          <UiButton size="sm" onClick={openCreateModal} className="mt-1 ld-no-print">
            <Plus className="w-3.5 h-3.5" />
            Cadastrar primeiro bem
          </UiButton>
        </UiCard>
      ) : showLabelsView ? (
        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 ld-print-expand">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 ld-print-labels-grid ld-print-expand">
            {filteredAssets.map((asset) => {
              const st = INTERNAL_STATUS_META[asset.status];
              return (
                <div
                  key={asset.id}
                  className="rounded-xl border border-[#DCE3F2] bg-white p-3 flex items-start justify-between gap-2.5 ld-print-keep"
                >
                  <UnitQrCodeSvg
                    value={asset.qrPayload}
                    label={asset.numeroPatrimonio}
                    size={52}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.8rem] font-bold text-[#0E1A3B] ld-tabular">
                      {asset.codigo}
                    </p>
                    <p className="text-[0.72rem] font-semibold text-[#163BB8] truncate ld-print-wrap">
                      {asset.nome}
                    </p>
                    <p className="text-[0.68rem] text-[#526082]">
                      {INTERNAL_ASSET_CATEGORY_META[asset.categoria].label}
                      {asset.localizacao ? ` · ${asset.localizacao}` : ''}
                    </p>
                    <p className="text-[0.68rem] font-mono text-[#526082]">
                      EAN: {asset.codigoBarras}
                    </p>
                  </div>
                  <div className="shrink-0 ld-no-print">
                    <UiStatusTag label={st.label} bg={st.bg} color={st.color} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <UiCard className="flex-1 min-h-0 flex flex-col overflow-hidden ld-print-expand">
          <div className="px-4 py-2.5 border-b border-[#DCE3F2] flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-[0.84rem] font-bold text-[#0E1A3B]">
              Imobilizado de Uso Interno ({filteredAssets.length})
            </h2>
            <span className="text-[0.68rem] text-[#526082]">
              Veículos, TI, galpão, ferramentas e mobiliário com etiqueta QR/EAN-13
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-auto ld-print-expand">
            <table className="w-full text-left border-collapse text-[0.74rem]">
              <thead className="sticky top-0 bg-[#F8FAFE] border-b border-[#DCE3F2] text-[0.68rem] text-[#526082] uppercase">
                <tr>
                  <th className="py-2 px-3 font-semibold">Código · Bem</th>
                  <th className="py-2 px-3 font-semibold">Categoria · Local</th>
                  <th className="py-2 px-3 font-semibold text-right">Compra / Deprec.</th>
                  <th className="py-2 px-3 font-semibold text-right">Saldo Financiado</th>
                  <th className="py-2 px-3 font-semibold">Garantia / Seguro</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                  <th className="py-2 px-3 font-semibold text-right ld-no-print">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2FA]">
                {filteredAssets.map((asset) => {
                  const st = INTERNAL_STATUS_META[asset.status];
                  const dep = computeInternalAssetDepreciation(asset, todayIso);
                  const segDays = getDaysUntil(asset.seguroVencimento, todayIso);
                  const garDays = getDaysUntil(asset.garantiaAte, todayIso);

                  return (
                    <tr key={asset.id} className="hover:bg-[#F8FAFE]">
                      <td className="py-2 px-3">
                        <div className="flex items-start gap-2">
                          <UnitQrCodeSvg
                            value={asset.qrPayload}
                            label={asset.codigo}
                            size={34}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0E1A3B]">
                              <span className="font-mono font-bold text-[#163BB8] mr-1.5">
                                {asset.codigo}
                              </span>
                              {asset.nome}
                            </p>
                            <p className="text-[0.68rem] text-[#7C88A8] ld-print-wrap">
                              EAN: <span className="font-mono">{asset.codigoBarras}</span>
                              {asset.notaFiscal ? ` · NF ${asset.notaFiscal}` : ''}
                              {asset.numeroSerie ? ` · Série/Placa: ${asset.numeroSerie}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-[#526082]">
                        <p className="font-semibold text-[#0E1A3B]">
                          {INTERNAL_ASSET_CATEGORY_META[asset.categoria].label}
                        </p>
                        <p className="text-[0.68rem] text-[#7C88A8]">
                          {asset.localizacao || 'Galpão / Sede'}
                          {asset.responsavel ? ` · Resp.: ${asset.responsavel}` : ''}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-right ld-tabular">
                        {canViewCosts ? (
                          <div>
                            <p className="font-semibold text-[#0E1A3B]">
                              {formatBRL(asset.valorCompraCents)}
                            </p>
                            <p className="text-[0.68rem] text-[#7C88A8]">
                              {asset.status === 'vendido'
                                ? `Vendido: ${formatBRL(asset.valorVendaCents)}`
                                : `Atual (${dep.ageMonths}m): ${formatBRL(dep.depreciatedCents)}`}
                            </p>
                          </div>
                        ) : (
                          'Restrito'
                        )}
                      </td>
                      <td className="py-2 px-3 text-right ld-tabular font-semibold text-[#B45309]">
                        {canViewCosts ? formatBRL(asset.saldoFinanciadoCents) : 'Restrito'}
                      </td>
                      <td className="py-2 px-3 text-[0.7rem]">
                        {asset.seguroVencimento ? (
                          <p
                            className={`flex items-center gap-1 ld-tabular ${
                              segDays !== null && segDays <= 30
                                ? 'text-[#B91C1C] font-semibold'
                                : 'text-[#526082]'
                            }`}
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            Seguro: {formatDateBR(asset.seguroVencimento)}
                          </p>
                        ) : null}
                        {asset.garantiaAte ? (
                          <p
                            className={`ld-tabular ${
                              garDays !== null && garDays <= 30
                                ? 'text-[#B45309] font-semibold'
                                : 'text-[#7C88A8]'
                            }`}
                          >
                            Garantia: {formatDateBR(asset.garantiaAte)}
                          </p>
                        ) : null}
                        {!asset.seguroVencimento && !asset.garantiaAte && (
                          <span className="text-[#7C88A8]">Não informado</span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <UiStatusTag label={st.label} bg={st.bg} color={st.color} />
                        {asset.ultimaConferenciaEm && (
                          <p className="text-[0.68rem] text-[#15803D] mt-0.5 ld-tabular">
                            Conf.: {formatDateBR(asset.ultimaConferenciaEm)}
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right ld-no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(asset)}
                            className="p-1.5 rounded-lg text-[#163BB8] hover:bg-[#E8EEFC] cursor-pointer"
                            title="Editar bem"
                            aria-label={`Editar ${asset.codigo}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {(asset.status === 'ativo' || asset.status === 'manutencao') && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextStatus =
                                    asset.status === 'ativo' ? 'manutencao' : 'ativo';
                                  updateAssetStatus(asset.id, nextStatus);
                                  onNotify(
                                    `${asset.codigo} marcado como ${INTERNAL_STATUS_META[nextStatus].label}.`,
                                    'info'
                                  );
                                }}
                                className="p-1.5 rounded-lg text-[#B45309] hover:bg-[#FEF3C7] cursor-pointer"
                                title={
                                  asset.status === 'ativo'
                                    ? 'Enviar para manutenção'
                                    : 'Retornar para ativo'
                                }
                                aria-label={`Alternar manutenção ${asset.codigo}`}
                              >
                                <Wrench className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSellTarget(asset);
                                  setSellValueTxt(
                                    formatBRL(dep.depreciatedCents, { withSymbol: false })
                                  );
                                  setSellNote('');
                                }}
                                className="p-1.5 rounded-lg text-[#15803D] hover:bg-[#E7F8EE] cursor-pointer"
                                title="Registrar venda do bem"
                                aria-label={`Vender ${asset.codigo}`}
                              >
                                <Banknote className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  updateAssetStatus(asset.id, 'baixado');
                                  logAudit(
                                    'Patrimônio',
                                    'Baixou bem interno',
                                    `${asset.codigo} (${asset.nome}) por ${actorName}`
                                  );
                                  onNotify(`${asset.codigo} baixado do imobilizado.`, 'warning');
                                }}
                                className="p-1.5 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                                title="Dar baixa patrimonial"
                                aria-label={`Dar baixa em ${asset.codigo}`}
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          {(asset.status === 'vendido' || asset.status === 'baixado') && (
                            <button
                              type="button"
                              onClick={() => {
                                updateAssetStatus(asset.id, 'ativo', { valorVendaCents: 0 });
                                onNotify(`${asset.codigo} restaurado para Ativo em uso.`, 'info');
                              }}
                              className="p-1.5 rounded-lg text-[#163BB8] hover:bg-[#E8EEFC] cursor-pointer"
                              title="Restaurar como ativo"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              requestConfirmDelete({
                                title: 'Excluir bem de uso interno?',
                                message: `Deseja remover "${asset.codigo} · ${asset.nome}" permanentemente do cadastro patrimonial?`,
                                onConfirm: () => {
                                  removeAsset(asset.id);
                                  logAudit(
                                    'Patrimônio',
                                    'Excluiu bem interno',
                                    `${asset.codigo} (${asset.nome}) por ${actorName}`
                                  );
                                  onNotify(`Bem ${asset.codigo} excluído.`, 'info');
                                },
                              })
                            }
                            className="p-1.5 rounded-lg text-[#7C88A8] hover:text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                            title="Excluir bem"
                            aria-label={`Excluir ${asset.codigo}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </UiCard>
      )}

      {/* Modal: Cadastrar / Editar Bem de Uso Interno */}
      <UiModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? `Editar Bem Interno · ${codigo}` : 'Cadastrar Bem de Uso Interno'}
        subtitle="Veículos, informática, prateleiras do galpão, ferramentas e mobiliário administrativo."
        maxWidthClass="max-w-[44rem]"
      >
        <form onSubmit={handleSaveForm} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Código patrimonial
              </label>
              <input
                type="text"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                disabled={Boolean(editingId)}
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem] font-mono disabled:bg-[#F1F5FC]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Nome / Descrição do bem *
              </label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Van Fiat Ducato Cargo, Notebook Dell, Estantes Aço..."
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Categoria
              </label>
              <select
                value={categoria}
                onChange={(e) => {
                  const nextCat = e.target.value as InternalAssetCategory;
                  setCategoria(nextCat);
                  if (!editingId) {
                    setVidaUtilMeses(INTERNAL_ASSET_CATEGORY_META[nextCat].defaultLifeMonths);
                  }
                }}
                className="w-full h-9 rounded-lg border border-[#CED8EC] bg-white px-2.5 text-[0.76rem]"
              >
                {(Object.keys(INTERNAL_ASSET_CATEGORY_META) as InternalAssetCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {INTERNAL_ASSET_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Nº Série / Placa
              </label>
              <input
                type="text"
                value={numeroSerie}
                onChange={(e) => setNumeroSerie(e.target.value)}
                placeholder="Opcional"
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Nota Fiscal
              </label>
              <input
                type="text"
                value={notaFiscal}
                onChange={(e) => setNotaFiscal(e.target.value)}
                placeholder="NF-e"
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Data da compra
              </label>
              <input
                type="date"
                value={dataCompra}
                onChange={(e) => setDataCompra(e.target.value)}
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Valor de compra (R$)
              </label>
              <input
                type="text"
                value={valorCompraTxt}
                onChange={(e) => setValorCompraTxt(e.target.value)}
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem] ld-tabular"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Vida útil (meses)
              </label>
              <input
                type="number"
                min={12}
                max={240}
                value={vidaUtilMeses}
                onChange={(e) => setVidaUtilMeses(Math.max(12, Number(e.target.value) || 60))}
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem] ld-tabular"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Saldo financiado restante (R$)
              </label>
              <input
                type="text"
                value={saldoFinanciadoTxt}
                onChange={(e) => setSaldoFinanciadoTxt(e.target.value)}
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem] ld-tabular"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Localização
              </label>
              <input
                type="text"
                value={localizacao}
                onChange={(e) => setLocalizacao(e.target.value)}
                placeholder="Ex.: Galpão, Escritório, Frota"
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Responsável
              </label>
              <input
                type="text"
                value={responsavel}
                onChange={(e) => setResponsavel(e.target.value)}
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Garantia até
              </label>
              <input
                type="date"
                value={garantiaAte}
                onChange={(e) => setGarantiaAte(e.target.value)}
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Apólice de seguro
              </label>
              <input
                type="text"
                value={seguroApolice}
                onChange={(e) => setSeguroApolice(e.target.value)}
                placeholder="Seguradora / Nº apólice"
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div>
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Vencimento do seguro
              </label>
              <input
                type="date"
                value={seguroVencimento}
                onChange={(e) => setSeguroVencimento(e.target.value)}
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
                Observações
              </label>
              <input
                type="text"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                placeholder="Detalhes adicionais, revisões, chassi, acessórios..."
                className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#DCE3F2]">
            <UiButton type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              Cancelar
            </UiButton>
            <UiButton type="submit" size="sm">
              {editingId ? 'Salvar alterações' : 'Cadastrar Bem'}
            </UiButton>
          </div>
        </form>
      </UiModal>

      {/* Modal: Registrar venda de bem interno */}
      <UiModal
        open={Boolean(sellTarget)}
        onClose={() => setSellTarget(null)}
        title={sellTarget ? `Registrar Venda · ${sellTarget.codigo}` : 'Registrar Venda'}
        subtitle={sellTarget?.nome}
        maxWidthClass="max-w-[28rem]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!sellTarget) return;
            const saleCents = Math.max(0, parseBRLToCents(sellValueTxt) ?? 0);
            updateAssetStatus(sellTarget.id, 'vendido', {
              valorVendaCents: saleCents,
              observacao: sellNote.trim()
                ? `${sellTarget.observacao ? `${sellTarget.observacao} · ` : ''}Venda: ${sellNote.trim()}`
                : sellTarget.observacao,
            });
            logAudit(
              'Patrimônio',
              'Vendeu bem de uso interno',
              `${sellTarget.codigo} (${sellTarget.nome}) por ${formatBRL(saleCents)} (${actorName})`
            );
            onNotify(
              `Venda de ${sellTarget.codigo} registrada por ${formatBRL(saleCents)}.`,
              'success'
            );
            setSellTarget(null);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Valor da venda realizada (R$)
            </label>
            <input
              type="text"
              value={sellValueTxt}
              onChange={(e) => setSellValueTxt(e.target.value)}
              className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.78rem] ld-tabular"
            />
          </div>
          <div>
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Comprador / Observação (opcional)
            </label>
            <input
              type="text"
              value={sellNote}
              onChange={(e) => setSellNote(e.target.value)}
              placeholder="Ex.: Comprador João · Recibo emitido"
              className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#DCE3F2]">
            <UiButton type="button" variant="outline" size="sm" onClick={() => setSellTarget(null)}>
              Cancelar
            </UiButton>
            <UiButton type="submit" size="sm">
              Confirmar Venda
            </UiButton>
          </div>
        </form>
      </UiModal>
    </div>
  );
};
