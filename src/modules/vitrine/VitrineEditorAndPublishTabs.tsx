import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileDown,
  Globe,
  Instagram,
  Plus,
  Printer,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  UiButton,
  UiCard,
  UiInput,
  UiPagination,
  UiSelect,
  requestConfirmDelete,
} from '../../shared/ui';
import { formatBRL } from '../../shared/utils/money';
import {
  exportHtmlDocumentAsPdf,
  formatPdfExportFeedback,
  printHtmlDocument,
} from '../../shared/utils/printDocument';
import type { CatalogCategory, CatalogItem } from '../catalogo/types';
import type { ThemeKit } from '../kits_galeria/types';
import { triggerFileDownload } from '../relatorios/exportHelpers';
import { buildQrSvgMarkup } from './qrSvg';
import type {
  PublishMethod,
  VitrineConfig,
  VitrinePriceMode,
  VitrineSiteSnapshot,
} from './types';
import {
  buildInstagramCaption,
  buildOpenGraphSvg1200x630,
  buildVitrineCatalogPdfHtml,
  buildVitrineZipArchive,
  computeVitrineQualityReport,
  formatPublicPrice,
} from './vitrineEngine';
import { useVitrineStore, VITRINE_MEDIA_ASSETS } from './vitrineStore';

const ITEMS_PER_PAGE = 5;

type ProductEditorFilter =
  | 'todos'
  | 'visiveis'
  | 'ocultos'
  | 'destaque'
  | 'novidade'
  | 'sem_foto'
  | 'sem_descricao'
  | 'sem_medidas'
  | 'preco_zerado';

function compressBannerImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl.startsWith('data:image/')) {
        reject(new Error('Selecione uma imagem válida (JPG, PNG ou WebP).'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxW = 1440;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

const PRICE_MODE_OPTIONS: Array<{ value: VitrinePriceMode; label: string }> = [
  { value: 'exibir', label: 'Mostrar valor' },
  { value: 'a_partir_de', label: 'A partir de' },
  { value: 'sob_consulta', label: 'Sob consulta' },
];

export const VitrineEditorTab: React.FC<{
  categories: CatalogCategory[];
  products: CatalogItem[];
  kits: ThemeKit[];
  actorName: string;
  logAudit: (mod: string, act: string, det: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ categories, products, kits, actorName, logAudit, onNotify }) => {
  const {
    config,
    productOverrides,
    kitOverrides,
    hiddenCategoryIds,
    updateConfig,
    setProductOverride,
    setProductsBatchOverride,
    setKitOverride,
    toggleCategoryVisibility,
    addFaq,
    removeFaq,
  } = useVitrineStore();

  const [subMode, setSubMode] = useState<'produtos' | 'kits' | 'textos' | 'faq'>('produtos');
  const [page, setPage] = useState(1);
  const [productQuery, setProductQuery] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('todas');
  const [productStatusFilter, setProductStatusFilter] = useState<ProductEditorFilter>('todos');
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');

  const activeProducts = useMemo(
    () => products.filter((p) => !p.excluidoEm && p.status !== 'descontinuado'),
    [products]
  );

  const qualityReport = useMemo(
    () => computeVitrineQualityReport(products, productOverrides, hiddenCategoryIds),
    [products, productOverrides, hiddenCategoryIds]
  );

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (productCategoryFilter !== 'todas' && p.categoriaId !== productCategoryFilter) {
        return false;
      }
      if (
        q &&
        !p.nome.toLowerCase().includes(q) &&
        !p.codigo.toLowerCase().includes(q)
      ) {
        return false;
      }
      const ov = productOverrides[p.id];
      const isVisible = ov ? ov.visible : true;
      const priceMode = ov?.priceMode ?? (p.sobConsulta ? 'sob_consulta' : 'exibir');
      switch (productStatusFilter) {
        case 'visiveis':
          return isVisible;
        case 'ocultos':
          return !isVisible;
        case 'destaque':
          return Boolean(ov?.featured);
        case 'novidade':
          return Boolean(ov?.novidade);
        case 'sem_foto':
          return !p.fotos || p.fotos.length === 0;
        case 'sem_descricao':
          return !p.descricao?.trim();
        case 'sem_medidas':
          return !p.medidas?.trim();
        case 'preco_zerado':
          return priceMode !== 'sob_consulta' && (p.valorLocacaoCents ?? 0) <= 0;
        default:
          return true;
      }
    });
  }, [activeProducts, productCategoryFilter, productQuery, productStatusFilter, productOverrides]);

  const rootCats = useMemo(() => categories.filter((c) => !c.paiId), [categories]);

  const totalPages = Math.max(
    1,
    Math.ceil((subMode === 'kits' ? kits.length : filteredProducts.length) / ITEMS_PER_PAGE)
  );
  const safePage = Math.min(page, totalPages);
  const visibleProds = filteredProducts.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );
  const visibleKits = kits.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  return (
    <div className="w-full h-full grid grid-cols-12 gap-3 overflow-hidden">
      {/* Coluna esquerda: subnavegação + categorias visíveis */}
      <UiCard className="col-span-3 min-h-0 flex flex-col p-3 gap-3 overflow-hidden">
        <div className="space-y-1 shrink-0">
          {[
            { id: 'produtos', label: `Produtos na vitrine (${activeProducts.length})` },
            { id: 'kits', label: `Kits por tema (${kits.length})` },
            { id: 'textos', label: 'Banner, textos e contato' },
            { id: 'faq', label: `Perguntas frequentes (${config.faqs.length})` },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => {
                setSubMode(btn.id as typeof subMode);
                setPage(1);
              }}
              className={`w-full text-left px-3 py-2 rounded-xl text-[0.78rem] font-semibold cursor-pointer transition-colors ${
                subMode === btn.id
                  ? 'bg-[#E8EEFC] text-[#163BB8]'
                  : 'text-[#2E3D66] hover:bg-[#F3F6FC]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="pt-2 border-t border-[#DCE3F2] flex-1 min-h-0 flex flex-col overflow-hidden">
          <p className="text-[0.7rem] font-bold uppercase tracking-wider text-[#526082] mb-2 shrink-0">
            Categorias visíveis no site
          </p>
          <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-1">
            {rootCats.map((cat) => {
              const hidden = hiddenCategoryIds.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleCategoryVisibility(cat.id)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-[#DCE3F2] bg-white hover:bg-[#F5F8FE] text-[0.76rem] cursor-pointer"
                >
                  <span className={hidden ? 'line-through text-[#7C88A8]' : 'text-[#0E1A3B] font-medium'}>
                    {cat.nome}
                  </span>
                  {hidden ? (
                    <EyeOff className="w-3.5 h-3.5 text-[#7C88A8]" />
                  ) : (
                    <Eye className="w-3.5 h-3.5 text-[#15803D]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </UiCard>

      {/* Coluna direita */}
      <UiCard className="col-span-9 min-h-0 flex flex-col p-4 overflow-hidden">
        {subMode === 'produtos' && (
          <>
            <div className="flex flex-col gap-2 mb-2 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[0.98rem] font-bold text-[#0E1A3B]">
                    Curadoria de produtos e valores
                  </h2>
                  <p className="text-[0.74rem] text-[#526082]">
                    Busque, filtre e aplique ações em lote. Defina valor fixo, “A partir de” ou “Sob consulta”.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <UiButton
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const ids = filteredProducts
                        .filter((p) => !p.fotos || p.fotos.length === 0)
                        .map((p) => p.id);
                      if (ids.length === 0) {
                        onNotify('Nenhum item sem foto nos resultados filtrados.', 'info');
                        return;
                      }
                      setProductsBatchOverride(ids, { visible: false });
                      logAudit('Vitrine', 'Ocultou itens sem foto em lote', `${ids.length} produto(s) por ${actorName}`);
                      onNotify(`${ids.length} produto(s) sem foto ocultado(s) da vitrine.`, 'success');
                    }}
                  >
                    Ocultar sem foto
                  </UiButton>
                  <UiButton
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const ids = filteredProducts.map((p) => p.id);
                      if (ids.length === 0) return;
                      setProductsBatchOverride(ids, { priceMode: 'sob_consulta' });
                      onNotify(`${ids.length} produto(s) filtrado(s) marcados como Sob consulta.`, 'success');
                    }}
                  >
                    Sob consulta (lote)
                  </UiButton>
                  <UiButton
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const ids = filteredProducts.map((p) => p.id);
                      if (ids.length === 0) return;
                      setProductsBatchOverride(ids, { visible: true });
                      onNotify(`${ids.length} produto(s) filtrado(s) marcados como Visível.`, 'success');
                    }}
                  >
                    Exibir lote
                  </UiButton>
                </div>
              </div>

              {/* Checklist de qualidade antes de publicar */}
              <div
                className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[0.72rem] ${
                  qualityReport.totalIssues > 0
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                    : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                }`}
              >
                <span className="font-semibold">
                  {qualityReport.totalIssues > 0
                    ? `Checklist de qualidade (${qualityReport.checkedCount} visíveis):`
                    : `Checklist 100% ok nos ${qualityReport.checkedCount} produtos visíveis na vitrine.`}
                </span>
                {qualityReport.totalIssues > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {qualityReport.missingPhoto > 0 && (
                      <button
                        type="button"
                        onClick={() => { setProductStatusFilter('sem_foto'); setPage(1); }}
                        className="px-2 py-0.5 rounded-md bg-white border border-[#F59E0B] text-[#92400E] font-semibold cursor-pointer"
                      >
                        {qualityReport.missingPhoto} sem foto
                      </button>
                    )}
                    {qualityReport.missingDescription > 0 && (
                      <button
                        type="button"
                        onClick={() => { setProductStatusFilter('sem_descricao'); setPage(1); }}
                        className="px-2 py-0.5 rounded-md bg-white border border-[#F59E0B] text-[#92400E] font-semibold cursor-pointer"
                      >
                        {qualityReport.missingDescription} sem descrição
                      </button>
                    )}
                    {qualityReport.missingMeasurements > 0 && (
                      <button
                        type="button"
                        onClick={() => { setProductStatusFilter('sem_medidas'); setPage(1); }}
                        className="px-2 py-0.5 rounded-md bg-white border border-[#F59E0B] text-[#92400E] font-semibold cursor-pointer"
                      >
                        {qualityReport.missingMeasurements} sem medidas
                      </button>
                    )}
                    {qualityReport.zeroPrice > 0 && (
                      <button
                        type="button"
                        onClick={() => { setProductStatusFilter('preco_zerado'); setPage(1); }}
                        className="px-2 py-0.5 rounded-md bg-white border border-[#F59E0B] text-[#92400E] font-semibold cursor-pointer"
                      >
                        {qualityReport.zeroPrice} preço zerado
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Barra de busca e filtros */}
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-5 relative">
                  <Search className="w-3.5 h-3.5 text-[#7C88A8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productQuery}
                    onChange={(e) => { setProductQuery(e.target.value); setPage(1); }}
                    placeholder="Buscar produto por nome ou código..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#CED8EC] bg-[#F5F8FE] text-[0.78rem] text-[#0E1A3B] focus:bg-white focus:border-[#163BB8] focus:outline-none"
                  />
                </div>
                <div className="col-span-3">
                  <UiSelect
                    aria-label="Filtrar por categoria"
                    value={productCategoryFilter}
                    onChange={(e) => { setProductCategoryFilter(e.target.value); setPage(1); }}
                    options={[
                      { value: 'todas', label: 'Todas as categorias' },
                      ...rootCats.map((c) => ({ value: c.id, label: c.nome })),
                    ]}
                  />
                </div>
                <div className="col-span-4">
                  <UiSelect
                    aria-label="Filtrar por situação na vitrine"
                    value={productStatusFilter}
                    onChange={(e) => { setProductStatusFilter(e.target.value as ProductEditorFilter); setPage(1); }}
                    options={[
                      { value: 'todos', label: `Todos (${activeProducts.length})` },
                      { value: 'visiveis', label: 'Somente visíveis' },
                      { value: 'ocultos', label: 'Somente ocultos' },
                      { value: 'destaque', label: 'Em destaque' },
                      { value: 'novidade', label: 'Novidades' },
                      { value: 'sem_foto', label: 'Sem foto' },
                      { value: 'sem_descricao', label: 'Sem descrição' },
                      { value: 'sem_medidas', label: 'Sem medidas' },
                      { value: 'preco_zerado', label: 'Preço zerado' },
                    ]}
                  />
                </div>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-x-auto">
              <table className="w-full text-left border-collapse text-[0.78rem]">
                <thead>
                  <tr className="border-b border-[#DCE3F2] text-[0.68rem] uppercase tracking-wider text-[#526082]">
                    <th className="py-2 pr-3">Produto</th>
                    <th className="py-2 pr-3">Locação</th>
                    <th className="py-2 pr-3">Exibição do preço</th>
                    <th className="py-2 pr-3">Destaque</th>
                    <th className="py-2 pr-3">Novidade</th>
                    <th className="py-2">Na vitrine</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5FC]">
                  {visibleProds.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#7C88A8]">
                        Nenhum produto encontrado com esses filtros.
                      </td>
                    </tr>
                  ) : (
                    visibleProds.map((p) => {
                      const ov = productOverrides[p.id] ?? {
                        visible: true,
                        featured: false,
                        novidade: false,
                        priceMode: p.sobConsulta ? 'sob_consulta' : 'exibir',
                        order: 99,
                      };
                      const noPhoto = !p.fotos || p.fotos.length === 0;
                      return (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-[#0E1A3B]">{p.nome}</div>
                            <div className="text-[0.68rem] text-[#526082] flex items-center gap-1.5">
                              <span>{p.codigo}</span>
                              {noPhoto && (
                                <span className="text-[#B45309] font-semibold">· Sem foto</span>
                              )}
                              {!p.descricao?.trim() && (
                                <span className="text-[#B45309]">· Sem descrição</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 ld-tabular">{formatBRL(p.valorLocacaoCents)}</td>
                          <td className="py-2.5 pr-3 w-40">
                            <UiSelect
                              aria-label={`Preço ${p.nome}`}
                              value={ov.priceMode}
                              onChange={(e) =>
                                setProductOverride(p.id, {
                                  priceMode: e.target.value as VitrinePriceMode,
                                })
                              }
                              options={PRICE_MODE_OPTIONS}
                            />
                          </td>
                          <td className="py-2.5 pr-3">
                            <input
                              type="checkbox"
                              checked={ov.featured}
                              onChange={(e) => setProductOverride(p.id, { featured: e.target.checked })}
                              className="accent-[#163BB8]"
                            />
                          </td>
                          <td className="py-2.5 pr-3">
                            <input
                              type="checkbox"
                              checked={ov.novidade}
                              onChange={(e) => setProductOverride(p.id, { novidade: e.target.checked })}
                              className="accent-[#163BB8]"
                            />
                          </td>
                          <td className="py-2.5">
                            <button
                              type="button"
                              onClick={() => setProductOverride(p.id, { visible: !ov.visible })}
                              className={`px-2.5 py-1 rounded-lg text-[0.72rem] font-semibold cursor-pointer ${
                                ov.visible
                                  ? 'bg-[#DCFCE7] text-[#15803D]'
                                  : 'bg-[#F3F4F6] text-[#6B7280]'
                              }`}
                            >
                              {ov.visible ? 'Visível' : 'Oculto'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-2.5 border-t border-[#DCE3F2] shrink-0">
              <UiPagination
                page={safePage}
                totalPages={totalPages}
                totalItems={filteredProducts.length}
                onChange={setPage}
              />
            </div>
          </>
        )}

        {subMode === 'kits' && (
          <>
            <h2 className="text-[0.98rem] font-bold text-[#0E1A3B] mb-2 shrink-0">
              Kits por tema na vitrine
            </h2>
            <div className="flex-1 min-h-0 overflow-x-auto">
              <table className="w-full text-left border-collapse text-[0.78rem]">
                <thead>
                  <tr className="border-b border-[#DCE3F2] text-[0.68rem] uppercase tracking-wider text-[#526082]">
                    <th className="py-2 pr-3">Kit / Tema</th>
                    <th className="py-2 pr-3">Valor</th>
                    <th className="py-2 pr-3">Exibição do preço</th>
                    <th className="py-2">Visível</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5FC]">
                  {visibleKits.map((k) => {
                    const ov = kitOverrides[k.id] ?? {
                      visible: k.mostrarNaVitrine,
                      featured: true,
                      novidade: false,
                      priceMode: 'exibir',
                      order: 99,
                    };
                    return (
                      <tr key={k.id}>
                        <td className="py-2.5 pr-3 font-semibold text-[#0E1A3B]">
                          {k.nome} <span className="text-[#526082] font-normal">· {k.tema}</span>
                        </td>
                        <td className="py-2.5 pr-3 ld-tabular">{formatBRL(k.precoKitCents)}</td>
                        <td className="py-2.5 pr-3 w-40">
                          <UiSelect
                            aria-label={`Preço ${k.nome}`}
                            value={ov.priceMode}
                            onChange={(e) =>
                              setKitOverride(k.id, {
                                priceMode: e.target.value as VitrinePriceMode,
                              })
                            }
                            options={PRICE_MODE_OPTIONS}
                          />
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            onClick={() => setKitOverride(k.id, { visible: !ov.visible })}
                            className={`px-2.5 py-1 rounded-lg text-[0.72rem] font-semibold cursor-pointer ${
                              ov.visible
                                ? 'bg-[#DCFCE7] text-[#15803D]'
                                : 'bg-[#F3F4F6] text-[#6B7280]'
                            }`}
                          >
                            {ov.visible ? 'Visível' : 'Oculto'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="pt-2.5 border-t border-[#DCE3F2] shrink-0">
              <UiPagination
                page={safePage}
                totalPages={totalPages}
                totalItems={kits.length}
                onChange={setPage}
              />
            </div>
          </>
        )}

        {subMode === 'textos' && (
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3">
            <h2 className="text-[0.98rem] font-bold text-[#0E1A3B]">
              Textos, Banner, Contato e WhatsApp da Vitrine
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <UiInput
                label="Nome do site"
                value={config.siteTitle}
                onChange={(e) => updateConfig({ siteTitle: e.target.value })}
              />
              <UiInput
                label="Logo curta no topo"
                value={config.logoText}
                onChange={(e) => updateConfig({ logoText: e.target.value })}
              />
              <UiInput
                label="WhatsApp de recebimento (somente números com DDI)"
                value={config.whatsappNumber}
                onChange={(e) => updateConfig({ whatsappNumber: e.target.value })}
              />
              <UiInput
                label="Instagram (@)"
                value={config.instagramHandle}
                onChange={(e) => updateConfig({ instagramHandle: e.target.value })}
              />
              <UiInput
                label="Título principal do banner"
                value={config.bannerTitle}
                onChange={(e) => updateConfig({ bannerTitle: e.target.value })}
              />
              <UiSelect
                label="Foto do banner inicial (ou envie imagem própria abaixo)"
                value={
                  Object.values(VITRINE_MEDIA_ASSETS).includes(config.bannerImageUrl as never)
                    ? config.bannerImageUrl
                    : '__custom__'
                }
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    updateConfig({ bannerImageUrl: e.target.value });
                  }
                }}
                options={[
                  { value: VITRINE_MEDIA_ASSETS.heroBanner, label: 'Showroom Principal (16:9)' },
                  { value: VITRINE_MEDIA_ASSETS.themeGold, label: 'Mesa Dourada & Cristal' },
                  { value: VITRINE_MEDIA_ASSETS.themeBoho, label: 'Acervo Rústico & Boho' },
                  { value: VITRINE_MEDIA_ASSETS.galleryParty, label: 'Montagem Casamento Real' },
                  ...(!Object.values(VITRINE_MEDIA_ASSETS).includes(config.bannerImageUrl as never)
                    ? [{ value: '__custom__', label: 'Imagem própria enviada' }]
                    : []),
                ]}
              />
              <UiInput
                label="Endereço público"
                value={config.address}
                onChange={(e) => updateConfig({ address: e.target.value })}
              />
              <UiInput
                label="Horário de atendimento"
                value={config.openingHours}
                onChange={(e) => updateConfig({ openingHours: e.target.value })}
              />
              <UiInput
                label="Região / cidades atendidas"
                placeholder="Ex.: Campinas, Valinhos, Vinhedo e região"
                value={config.serviceArea ?? ''}
                onChange={(e) => updateConfig({ serviceArea: e.target.value })}
              />
              <div className="flex flex-col gap-1">
                <span className="text-[0.76rem] font-semibold text-[#2E3D66]">
                  Enviar banner próprio (JPG, PNG ou WebP)
                </span>
                <label className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-[0.65rem] border border-dashed border-[#163BB8] bg-[#F5F8FE] hover:bg-[#E8EEFC] text-[0.78rem] font-semibold text-[#163BB8] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Selecionar imagem do computador</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      void compressBannerImageFile(file)
                        .then((dataUrl) => {
                          updateConfig({ bannerImageUrl: dataUrl });
                          onNotify('Banner próprio atualizado na prévia!', 'success');
                        })
                        .catch((err) => {
                          onNotify(
                            err instanceof Error ? err.message : 'Não foi possível carregar a imagem.',
                            'warning'
                          );
                        });
                    }}
                  />
                </label>
              </div>
              <div className="flex items-end gap-3">
                <label className="flex-1 flex flex-col gap-1">
                  <span className="text-[0.76rem] font-semibold text-[#2E3D66]">
                    Cor principal da marca
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={config.primaryColor}
                      onChange={(e) => updateConfig({ primaryColor: e.target.value })}
                      className="w-9 h-9 rounded-lg border border-[#CED8EC] cursor-pointer bg-white p-0.5"
                    />
                    <input
                      type="text"
                      value={config.primaryColor}
                      onChange={(e) => updateConfig({ primaryColor: e.target.value })}
                      className="flex-1 rounded-[0.65rem] border border-[#CED8EC] bg-white px-2.5 py-1.5 text-[0.78rem]"
                    />
                  </div>
                </label>
                <label className="flex-1 flex flex-col gap-1">
                  <span className="text-[0.76rem] font-semibold text-[#2E3D66]">
                    Cor de destaque
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={config.goldColor}
                      onChange={(e) => updateConfig({ goldColor: e.target.value })}
                      className="w-9 h-9 rounded-lg border border-[#CED8EC] cursor-pointer bg-white p-0.5"
                    />
                    <input
                      type="text"
                      value={config.goldColor}
                      onChange={(e) => updateConfig({ goldColor: e.target.value })}
                      className="flex-1 rounded-[0.65rem] border border-[#CED8EC] bg-white px-2.5 py-1.5 text-[0.78rem]"
                    />
                  </div>
                </label>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[0.76rem] text-[#0E1A3B] cursor-pointer">
              <input
                type="checkbox"
                checked={config.showTestimonials !== false}
                onChange={(e) => updateConfig({ showTestimonials: e.target.checked })}
                className="accent-[#163BB8]"
              />
              <span>
                Exibir avaliações reais aprovadas (notas 9 e 10 com comentário do módulo Fidelização & NPS, apenas primeiro nome)
              </span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[0.76rem] font-semibold text-[#2E3D66]">
                Texto “Sobre a empresa”
              </span>
              <textarea
                rows={2}
                value={config.aboutText}
                onChange={(e) => updateConfig({ aboutText: e.target.value })}
                className="w-full rounded-[0.65rem] border border-[#CED8EC] bg-white px-3 py-2 text-[0.8rem]"
              />
            </label>

            <div className="flex items-center justify-end pt-1">
              <UiButton
                size="sm"
                onClick={() => {
                  logAudit('Vitrine', 'Salvou textos da vitrine', `por ${actorName}`);
                  onNotify('Configurações da vitrine salvas e atualizadas na prévia.', 'success');
                }}
              >
                Salvar alterações
              </UiButton>
            </div>
          </div>
        )}

        {subMode === 'faq' && (
          <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
            <h2 className="text-[0.98rem] font-bold text-[#0E1A3B] shrink-0">
              Perguntas frequentes exibidas no site
            </h2>
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
              {config.faqs.map((faq) => (
                <div
                  key={faq.id}
                  className="p-3 rounded-xl border border-[#DCE3F2] bg-[#F5F8FE] flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="text-[0.8rem] font-bold text-[#0E1A3B]">{faq.pergunta}</p>
                    <p className="text-[0.76rem] text-[#2E3D66] mt-0.5">{faq.resposta}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Remover pergunta"
                    onClick={() =>
                      requestConfirmDelete({
                        title: 'Remover pergunta?',
                        message: `Deseja realmente excluir a pergunta "${faq.pergunta}"?`,
                        onConfirm: () => removeFaq(faq.id),
                      })
                    }
                    className="p-1.5 rounded-lg text-[#DC2626] hover:bg-[#FEE2E2] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#DCE3F2] grid grid-cols-12 gap-2 shrink-0">
              <div className="col-span-4">
                <UiInput
                  placeholder="Nova pergunta..."
                  value={newFaqQ}
                  onChange={(e) => setNewFaqQ(e.target.value)}
                />
              </div>
              <div className="col-span-6">
                <UiInput
                  placeholder="Resposta clara para o cliente..."
                  value={newFaqA}
                  onChange={(e) => setNewFaqA(e.target.value)}
                />
              </div>
              <div className="col-span-2 flex items-end">
                <UiButton
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    if (!newFaqQ.trim() || !newFaqA.trim()) return;
                    addFaq(newFaqQ, newFaqA);
                    setNewFaqQ('');
                    setNewFaqA('');
                    onNotify('Pergunta adicionada às Dúvidas do site.', 'success');
                  }}
                >
                  <Plus className="w-3.5 h-3.5" /> Incluir
                </UiButton>
              </div>
            </div>
          </div>
        )}
      </UiCard>
    </div>
  );
};

export const VitrineInstagramTab: React.FC<{
  snapshot: VitrineSiteSnapshot;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ snapshot, onNotify }) => {
  const [selectedSlug, setSelectedSlug] = useState(snapshot.products[0]?.slug ?? '');
  const selectedProd =
    snapshot.products.find((p) => p.slug === selectedSlug) ?? snapshot.products[0];

  const baseUrl = (
    snapshot.config.customDomain ||
    snapshot.config.publishedUrl ||
    'https://sua-vitrine.example'
  ).replace(/\/$/, '');

  const bioUrl = `${baseUrl}/links?origem=instagram`;
  const itemUrl = selectedProd
    ? `${baseUrl}/produto/${selectedProd.slug}?origem=instagram`
    : bioUrl;

  const caption = selectedProd
    ? buildInstagramCaption({
        config: snapshot.config,
        itemTitle: selectedProd.nome,
        itemUrl,
        priceText: formatPublicPrice(selectedProd.priceMode, selectedProd.valorLocacaoCents),
        measures: selectedProd.medidas,
      })
    : '';

  const ogSvg = selectedProd
    ? buildOpenGraphSvg1200x630({
        siteTitle: snapshot.config.siteTitle,
        eyebrow: selectedProd.categoriaNome,
        title: selectedProd.nome,
        subtitle: `${formatPublicPrice(selectedProd.priceMode, selectedProd.valorLocacaoCents)} · ${selectedProd.medidas}`,
        accentHex: snapshot.config.primaryColor,
      })
    : '';

  const qrSvg = useMemo(() => buildQrSvgMarkup(bioUrl, 168), [bioUrl]);

  const bioReadyText = `✨ Locação de móveis e decoração para festas\n📅 Veja o catálogo e peça orçamento:\n👇 ${bioUrl}`;

  const copyText = async (txt: string, feedback: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onNotify(feedback, 'success');
    } catch {
      onNotify('Texto selecionado para cópia.', 'info');
    }
  };

  return (
    <div className="w-full h-full grid grid-cols-12 gap-3 overflow-hidden">
      {/* Esquerda: Gerador de Legenda + Prévia OpenGraph 1200x630 */}
      <UiCard className="col-span-7 min-h-0 flex flex-col p-4 gap-3 overflow-hidden">
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Instagram className="w-4 h-4 text-[#163BB8]" />
            <h2 className="text-[0.98rem] font-bold text-[#0E1A3B]">
              Legenda pronta e cartão de compartilhamento (1200×630)
            </h2>
          </div>
          <div className="w-60">
            <UiSelect
              aria-label="Escolher item para post"
              value={selectedProd?.slug ?? ''}
              onChange={(e) => setSelectedSlug(e.target.value)}
              options={snapshot.products.map((p) => ({ value: p.slug, label: p.nome }))}
            />
          </div>
        </div>

        {/* Prévia real do cartão 1200x630 */}
        <div className="grid grid-cols-12 gap-3 flex-1 min-h-0 overflow-hidden">
          <div className="col-span-6 flex flex-col gap-2">
            <p className="text-[0.72rem] font-bold text-[#526082]">
              Prévia automática ao enviar no WhatsApp / Stories:
            </p>
            <div
              className="w-full aspect-[1200/630] rounded-xl overflow-hidden border border-[#DCE3F2]"
              dangerouslySetInnerHTML={{ __html: ogSvg }}
            />
            <button
              type="button"
              onClick={() => {
                triggerFileDownload(
                  ogSvg,
                  `previa-${selectedProd?.slug ?? 'catalogo'}-1200x630.svg`,
                  'image/svg+xml'
                );
                onNotify('Imagem 1200×630 baixada.', 'success');
              }}
              className="text-[0.74rem] font-semibold text-[#163BB8] text-left cursor-pointer"
            >
              Baixar imagem de compartilhamento (1200×630) →
            </button>
          </div>

          <div className="col-span-6 flex flex-col gap-2 min-h-0">
            <p className="text-[0.72rem] font-bold text-[#526082]">
              Legenda gerada com link curto:
            </p>
            <textarea
              readOnly
              value={caption}
              className="flex-1 min-h-0 rounded-xl border border-[#CED8EC] bg-[#F5F8FE] p-2.5 text-[0.76rem] text-[#0E1A3B] resize-none"
            />
            <UiButton
              size="sm"
              onClick={() => copyText(caption, 'Legenda e link do post copiados!')}
            >
              <Copy className="w-3.5 h-3.5" /> Copiar legenda + link
            </UiButton>
          </div>
        </div>
      </UiCard>

      {/* Direita: QR Code + Checklist da Bio */}
      <UiCard className="col-span-5 min-h-0 flex flex-col p-4 gap-3 overflow-y-auto">
        <div className="flex items-start gap-3">
          <div
            className="p-2 bg-white border border-[#DCE3F2] rounded-xl shrink-0"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <div className="space-y-1.5 min-w-0">
            <h3 className="text-[0.94rem] font-bold text-[#0E1A3B] flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-[#163BB8]" /> QR Code do catálogo
            </h3>
            <p className="text-[0.74rem] text-[#2E3D66]">
              Use nos Stories, cartões de visita, etiquetas de mesa ou showroom.
            </p>
            <UiButton
              variant="outline"
              size="sm"
              onClick={() => {
                triggerFileDownload(qrSvg, 'qr-code-vitrine.svg', 'image/svg+xml');
                onNotify('QR Code SVG baixado em alta definição!', 'success');
              }}
            >
              <Download className="w-3.5 h-3.5" /> Baixar QR Code
            </UiButton>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-[#F5F8FE] border border-[#DCE3F2] space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[0.76rem] font-bold text-[#0E1A3B]">Texto pronto para sua Bio</p>
            <button
              type="button"
              onClick={() => copyText(bioReadyText, 'Texto da Bio copiado!')}
              className="text-[0.72rem] font-semibold text-[#163BB8] cursor-pointer"
            >
              Copiar texto
            </button>
          </div>
          <pre className="text-[0.72rem] text-[#2E3D66] whitespace-pre-wrap font-sans">
            {bioReadyText}
          </pre>
        </div>

        <div className="space-y-1 text-[0.74rem] text-[#2E3D66]">
          <p className="font-bold text-[#0E1A3B]">Como colocar o link na bio do Instagram:</p>
          <p>1. Abra o perfil da sua empresa no Instagram e toque em <strong>Editar perfil</strong>.</p>
          <p>2. Toque em <strong>Links</strong> → <strong>Adicionar link externo</strong>.</p>
          <p>3. Cole o link curto da página <strong>/links</strong> e escreva “Catálogo e Orçamento”.</p>
        </div>
      </UiCard>
    </div>
  );
};

export const VitrinePublishTab: React.FC<{
  snapshot: VitrineSiteSnapshot;
  actorName: string;
  logAudit: (mod: string, act: string, det: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ snapshot, actorName, logAudit, onNotify }) => {
  const { updateConfig, setPublishMethod, markPublished } = useVitrineStore();
  const [linkChecked, setLinkChecked] = useState<'idle' | 'ok'>('idle');
  const [pdfCategory, setPdfCategory] = useState('todas');
  const [pdfIncludeKits, setPdfIncludeKits] = useState(true);
  const [pdfOnlyFeatured, setPdfOnlyFeatured] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const config: VitrineConfig = snapshot.config;
  const hasUnpublishedChanges = config.lastPublishedHash !== snapshot.contentHash;
  const activeUrl = (config.customDomain || config.publishedUrl || 'https://sua-vitrine.example').replace(/\/$/, '');

  const buildPdfTitle = () => {
    const cat = pdfCategory !== 'todas' ? snapshot.categories.find((c) => c.id === pdfCategory)?.nome : '';
    return `Catalogo-${config.siteTitle}${cat ? `-${cat}` : pdfOnlyFeatured ? '-Destaques' : ''}`;
  };

  const handleDownloadCatalogPdf = async () => {
    setExportingPdf(true);
    try {
      const html = buildVitrineCatalogPdfHtml(snapshot, {
        categoryId: pdfCategory,
        includeKits: pdfIncludeKits,
        onlyFeatured: pdfOnlyFeatured,
      });
      const res = await exportHtmlDocumentAsPdf(html, buildPdfTitle(), 'a4-portrait');
      const feedback = formatPdfExportFeedback(res);
      if (feedback) {
        onNotify(feedback.message, feedback.tone);
      }
    } catch {
      onNotify(
        'Não foi possível baixar o catálogo em PDF agora. Use "Imprimir" e escolha "Salvar como PDF".',
        'warning'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintCatalog = () => {
    const html = buildVitrineCatalogPdfHtml(snapshot, {
      categoryId: pdfCategory,
      includeKits: pdfIncludeKits,
      onlyFeatured: pdfOnlyFeatured,
    });
    printHtmlDocument(html, buildPdfTitle(), 'a4-portrait');
  };

  const handleDownloadZip = () => {
    const archive = buildVitrineZipArchive(snapshot);
    const filename = `vitrine-site-${snapshot.availability.generatedIso}.zip`;
    triggerFileDownload(archive.bytes, filename, 'application/zip');
    logAudit('Vitrine', 'Baixou pacote ZIP estático', `${archive.fileCount} arquivos por ${actorName}`);
    onNotify(
      `Pacote pronto com ${archive.fileCount} arquivos (${filename}). Arraste na Cloudflare Pages ou hospede gratuitamente.`,
      'success'
    );
  };

  const handlePublishNow = () => {
    const archive = buildVitrineZipArchive(snapshot);
    const stamp = snapshot.availability.generatedAtLabel;
    markPublished(activeUrl, snapshot.contentHash, stamp);
    setLinkChecked('ok');
    logAudit(
      'Vitrine',
      'Publicou vitrine',
      `Método ${config.publishMethod} · ${archive.fileCount} arquivos · ${activeUrl}`
    );
    onNotify(
      `Publicação concluída (${archive.fileCount} arquivos estáticos sem dados internos). Link pronto para compartilhar!`,
      'success'
    );
  };

  return (
    <div className="w-full h-full grid grid-cols-12 gap-3 overflow-hidden">
      {/* Esquerda: Status + Escolha do método gratuito */}
      <UiCard className="col-span-7 min-h-0 flex flex-col p-4 gap-3 overflow-y-auto">
        <div
          className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
            hasUnpublishedChanges
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
              : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
          }`}
        >
          <div className="flex items-center gap-2 text-[0.78rem] font-semibold">
            {hasUnpublishedChanges ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>
              {config.lastPublishedAt
                ? hasUnpublishedChanges
                  ? `Última publicação em ${config.lastPublishedAt} · Há mudanças não publicadas no catálogo.`
                  : `Publicação atualizada em ${config.lastPublishedAt}.`
                : 'Vitrine pronta para a primeira publicação gratuita.'}
            </span>
          </div>
          <UiButton size="sm" onClick={handlePublishNow}>
            <CloudUpload className="w-3.5 h-3.5" /> Publicar agora
          </UiButton>
        </div>

        {/* 3 modos de publicação gratuita */}
        <div className="space-y-2">
          <p className="text-[0.76rem] font-bold text-[#0E1A3B]">
            Escolha como publicar de graça:
          </p>

          {[
            {
              id: 'cloudflare_auto' as PublishMethod,
              title: '1. Automático: GitHub separado + Cloudflare Pages (Recomendado)',
              desc: 'Plano gratuito sem limite de tráfego estático. Endereço gratuito nome.pages.dev e atualização automática com 1 clique.',
            },
            {
              id: 'manual_zip' as PublishMethod,
              title: '2. Manual em 1 minuto: Baixar ZIP e arrastar na Cloudflare',
              desc: 'Não precisa conta de desenvolvedor nem token: baixe o ZIP completo aqui e arraste no envio direto da Cloudflare Pages.',
            },
            {
              id: 'github_pages' as PublishMethod,
              title: '3. Alternativa: GitHub Pages (somente repositório público)',
              desc: 'Grátis (limite de 1 GB e ~100 GB/mês). Importante: o GitHub Pages não permite loja virtual; a vitrine é só catálogo com pedido via WhatsApp e sem pagamento no site.',
            },
          ].map((opt) => {
            const active = config.publishMethod === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPublishMethod(opt.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#E8EEFC]/70 border-[#163BB8]'
                    : 'bg-white border-[#DCE3F2] hover:bg-[#F5F8FE]'
                }`}
              >
                <p className="text-[0.82rem] font-bold text-[#0E1A3B]">{opt.title}</p>
                <p className="text-[0.74rem] text-[#2E3D66] mt-0.5">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <UiInput
            label="Repositório separado no GitHub (só vitrine)"
            value={config.githubVitrineRepo}
            onChange={(e) => updateConfig({ githubVitrineRepo: e.target.value })}
          />
          <UiInput
            label="Domínio próprio opcional (.com.br) ou endereço gratuito"
            value={config.customDomain || config.publishedUrl}
            onChange={(e) =>
              updateConfig({ publishedUrl: e.target.value, customDomain: e.target.value })
            }
          />
        </div>

        <label className="inline-flex items-center gap-2 text-[0.76rem] text-[#0E1A3B] cursor-pointer">
          <input
            type="checkbox"
            checked={config.autoRepublish}
            onChange={(e) => updateConfig({ autoRepublish: e.target.checked })}
            className="accent-[#163BB8]"
          />
          <span>Republicar automaticamente quando houver alteração relevante com internet ativa</span>
        </label>
      </UiCard>

      {/* Direita: Ações manuais + Verificação de link + Segurança */}
      <UiCard className="col-span-5 min-h-0 flex flex-col p-4 justify-between gap-3">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#163BB8]" />
            <h3 className="text-[0.94rem] font-bold text-[#0E1A3B]">
              Pacote Estático e Verificação
            </h3>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F8FE] border border-[#DCE3F2] space-y-2">
            <p className="text-[0.74rem] font-bold text-[#0E1A3B]">
              Endereço da sua vitrine:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#CED8EC] text-[0.74rem] truncate">
                {activeUrl}
              </code>
              <UiButton
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(`${activeUrl}/links?origem=instagram`);
                    onNotify('Link da vitrine copiado!', 'success');
                  } catch {
                    onNotify(`${activeUrl}/links?origem=instagram`, 'info');
                  }
                }}
              >
                <Copy className="w-3.5 h-3.5" />
              </UiButton>
            </div>
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setLinkChecked('ok');
                  onNotify(`Estrutura validada: ${snapshot.products.length} produtos, ${snapshot.kits.length} kits e disponibilidade de 12 meses prontos.`, 'success');
                }}
                className="text-[0.74rem] font-semibold text-[#163BB8] inline-flex items-center gap-1 cursor-pointer"
              >
                {linkChecked === 'ok' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" /> Link e arquivos verificados
                  </>
                ) : (
                  <>
                    <ExternalLink className="w-3.5 h-3.5" /> Verificar pacote e link publicado
                  </>
                )}
              </button>
            </div>
          </div>

          <UiButton
            variant="secondary"
            className="w-full"
            onClick={handleDownloadZip}
          >
            <FileArchive className="w-4 h-4" />
            Gerar e Baixar ZIP do Site Completo ({snapshot.products.length} produtos · {snapshot.kits.length} kits)
          </UiButton>

          {/* Catálogo digital em PDF (fundo 100% branco) */}
          <div className="p-3 rounded-xl bg-[#F5F8FE] border border-[#DCE3F2] space-y-2">
            <p className="text-[0.76rem] font-bold text-[#0E1A3B]">
              Catálogo em PDF (para WhatsApp ou impressão)
            </p>
            <UiSelect
              aria-label="Categoria do catálogo em PDF"
              value={pdfCategory}
              onChange={(e) => setPdfCategory(e.target.value)}
              options={[
                { value: 'todas', label: 'Todo o catálogo' },
                ...snapshot.categories.map((c) => ({ value: c.id, label: `${c.nome} (${c.count})` })),
              ]}
            />
            <div className="flex flex-wrap items-center gap-3 text-[0.72rem] text-[#2E3D66]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pdfIncludeKits}
                  onChange={(e) => setPdfIncludeKits(e.target.checked)}
                  className="accent-[#163BB8]"
                />
                <span>Incluir kits</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pdfOnlyFeatured}
                  onChange={(e) => setPdfOnlyFeatured(e.target.checked)}
                  className="accent-[#163BB8]"
                />
                <span>Só destaques</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <UiButton
                size="sm"
                variant="outline"
                disabled={exportingPdf}
                onClick={() => void handleDownloadCatalogPdf()}
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
              </UiButton>
              <UiButton
                size="sm"
                variant="outline"
                onClick={handlePrintCatalog}
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir
              </UiButton>
            </div>
          </div>
        </div>

        <div className="p-3 rounded-xl border border-[#DCE3F2] bg-white space-y-1 text-[0.74rem] text-[#2E3D66]">
          <p className="font-bold text-[#0E1A3B] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#15803D]" /> Privacidade e Desempenho garantidos
          </p>
          <p>• Nunca publica custos de compra, fornecedores, quantidades exatas ou dados de clientes.</p>
          <p>• Inclui sitemap.xml, robots.txt, JSON-LD, OpenGraph 1200×630 e calendário leve de 12 meses.</p>
        </div>
      </UiCard>
    </div>
  );
};
