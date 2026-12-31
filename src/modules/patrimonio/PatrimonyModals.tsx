import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  History,
  Save,
  Wrench,
} from 'lucide-react';
import { UiButton, UiModal, UiStatusTag } from '../../shared/ui';
import { formatDateBR } from '../../shared/utils/dates';
import { formatBRL, parseBRLToCents } from '../../shared/utils/money';
import { hasSensitivePermission } from '../acesso/permissions';
import type { CatalogItem, ProductUnit } from '../catalogo/types';
import type { PatrimonyTaggedUnit } from './patrimonyEngine';

export const UNIT_STATUS_META: Record<
  ProductUnit['status'],
  { label: string; bg: string; color: string }
> = {
  disponivel: { label: 'Disponível', bg: '#E7F8EE', color: '#15803D' },
  em_locacao: { label: 'Em locação', bg: '#DBEAFE', color: '#1D4ED8' },
  manutencao: { label: 'Manutenção', bg: '#FEF3C7', color: '#B45309' },
  baixa: { label: 'Baixa', bg: '#FEE2E2', color: '#B91C1C' },
};

export const UnitQrCodeSvg: React.FC<{ value: string; label: string; size?: number }> = ({
  value,
  label,
  size = 44,
}) => {
  const qr = useMemo(() => {
    if (!value) return null;
    try {
      const code = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const count = code.modules.size;
      const paths: string[] = [];
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (code.modules.get(r, c)) {
            paths.push(`M${c},${r}h1v1h-1z`);
          }
        }
      }
      return { viewBoxSize: count + 2, d: paths.join('') };
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) return null;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR Code ${label}`}
      className="shrink-0 rounded border border-[#E2E8F0] bg-white"
    >
      <rect width={qr.viewBoxSize} height={qr.viewBoxSize} fill="#FFFFFF" />
      <g transform="translate(1, 1)">
        <path d={qr.d} fill="#0E1A3B" />
      </g>
    </svg>
  );
};

export const UnitDetailModal: React.FC<{
  entry: PatrimonyTaggedUnit | null;
  canViewCosts: boolean;
  onClose: () => void;
  onChangeStatus: (productId: string, unitId: string, status: ProductUnit['status'], note?: string) => void;
  onSaveNote: (productId: string, unitId: string, note: string) => void;
  onOpenDamageModal: (productId: string, unitId: string, presetType: 'conserto' | 'descarte') => void;
}> = ({
  entry,
  canViewCosts,
  onClose,
  onChangeStatus,
  onSaveNote,
  onOpenDamageModal,
}) => {
  const [noteDraft, setNoteDraft] = useState('');

  useEffect(() => {
    setNoteDraft(entry?.unit.observacao ?? '');
  }, [entry?.unit.id, entry?.unit.observacao]);

  if (!entry) return null;
  const st = UNIT_STATUS_META[entry.unit.status];
  const history = entry.unit.historico ?? [];

  return (
    <UiModal
      open={Boolean(entry)}
      title={`Ficha da Peça · ${entry.unit.numeroPatrimonio}`}
      subtitle={`${entry.productCode} · ${entry.productName} (${entry.categoryName})`}
      onClose={onClose}
      maxWidthClass="max-w-[44rem]"
    >
      <div className="space-y-4">
        {/* Identificação + QR */}
        <div className="rounded-xl border border-[#DCE3F2] bg-[#F8FAFE] p-3.5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <UnitQrCodeSvg
              value={entry.unit.qrPayload}
              label={entry.unit.numeroPatrimonio}
              size={72}
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-[1rem] font-extrabold text-[#0E1A3B] ld-tabular">
                  {entry.unit.numeroPatrimonio}
                </span>
                <UiStatusTag label={st.label} bg={st.bg} color={st.color} />
              </div>
              <p className="text-[0.74rem] text-[#526082] font-mono">
                EAN-13: {entry.unit.codigoBarras}
              </p>
              <p className="text-[0.72rem] text-[#526082]">
                Valor de reposição:{' '}
                <strong className="text-[#163BB8] ld-tabular">
                  {formatBRL(entry.replacementCents)}
                </strong>
                {entry.dataCompra ? ` · Comprado em ${formatDateBR(entry.dataCompra)}` : ''}
              </p>
              <p className="text-[0.72rem] text-[#526082]">
                Última conferência física:{' '}
                <strong className="text-[#0E1A3B]">
                  {entry.unit.ultimaConferenciaEm
                    ? formatDateBR(entry.unit.ultimaConferenciaEm)
                    : 'Ainda não bipada'}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 min-w-[11rem]">
            <label className="text-[0.68rem] font-semibold text-[#526082]">
              Alterar status rápido
            </label>
            <select
              aria-label="Status na ficha da peça"
              value={entry.unit.status}
              onChange={(e) =>
                onChangeStatus(
                  entry.productId,
                  entry.unit.id,
                  e.target.value as ProductUnit['status']
                )
              }
              className="h-8 rounded-lg border border-[#CED8EC] bg-white px-2.5 text-[0.74rem] font-semibold text-[#0E1A3B]"
            >
              <option value="disponivel">Disponível</option>
              <option value="em_locacao">Em locação</option>
              <option value="manutencao">Manutenção</option>
              <option value="baixa">Baixa definitiva</option>
            </select>
          </div>
        </div>

        {/* Métricas de uso e contrato ativo */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-[#DCE3F2] bg-white px-3 py-2.5">
            <p className="text-[0.68rem] font-semibold text-[#526082]">Locações do item / peça</p>
            <p className="text-[0.95rem] font-extrabold text-[#0E1A3B] ld-tabular">
              {entry.unit.locacoesCount > 0 ? entry.unit.locacoesCount : entry.productRentalsCount}{' '}
              locação(ões)
            </p>
            {entry.activeContractNumber && (
              <p className="text-[0.68rem] text-[#1D4ED8] font-semibold truncate">
                Em {entry.activeContractNumber} · {entry.activeCustomerName}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3F2] bg-white px-3 py-2.5">
            <p className="text-[0.68rem] font-semibold text-[#526082]">Avarias registradas</p>
            <p className="text-[0.95rem] font-extrabold text-[#B45309] ld-tabular">
              {entry.unit.avariasCount} ocorrência(s)
            </p>
          </div>

          <div className="rounded-xl border border-[#DCE3F2] bg-white px-3 py-2.5">
            <p className="text-[0.68rem] font-semibold text-[#526082]">Receita da peça</p>
            <p className="text-[0.95rem] font-extrabold text-[#15803D] ld-tabular">
              {canViewCosts ? formatBRL(entry.unit.receitaAcumuladaCents) : 'Acesso restrito'}
            </p>
          </div>
        </div>

        {/* Observação & Ações */}
        <div className="rounded-xl border border-[#DCE3F2] bg-white p-3 space-y-2">
          <label className="text-[0.72rem] font-bold text-[#0E1A3B] block">
            Observações de estado / localização no galpão
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Ex.: Corredor B, estante 2 · pequeno risco na base"
              className="flex-1 min-w-[14rem] h-8 rounded-lg border border-[#CED8EC] px-2.5 text-[0.74rem] text-[#0E1A3B] outline-none focus:border-[#163BB8]"
            />
            <UiButton
              size="sm"
              variant="secondary"
              onClick={() => onSaveNote(entry.productId, entry.unit.id, noteDraft)}
            >
              <Save className="w-3.5 h-3.5" />
              Salvar nota
            </UiButton>
          </div>

          <div className="pt-2 border-t border-[#EEF2FA] flex flex-wrap items-center gap-2">
            {entry.unit.status !== 'disponivel' && (
              <UiButton
                size="sm"
                variant="secondary"
                onClick={() =>
                  onChangeStatus(entry.productId, entry.unit.id, 'disponivel', 'Liberada na ficha')
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />
                Marcar Disponível
              </UiButton>
            )}
            <UiButton
              size="sm"
              variant="outline"
              onClick={() => onOpenDamageModal(entry.productId, entry.unit.id, 'conserto')}
            >
              <Wrench className="w-3.5 h-3.5 text-[#B45309]" />
              Abrir O.S. de Conserto
            </UiButton>
            <UiButton
              size="sm"
              variant="danger"
              onClick={() => onOpenDamageModal(entry.productId, entry.unit.id, 'descarte')}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Dar Baixa Definitiva
            </UiButton>
          </div>
        </div>

        {/* Linha do tempo da peça */}
        <div className="rounded-xl border border-[#DCE3F2] bg-white p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[0.74rem] font-bold text-[#0E1A3B]">
            <History className="w-4 h-4 text-[#163BB8]" />
            <span>Histórico da peça</span>
          </div>
          {history.length === 0 ? (
            <p className="text-[0.72rem] text-[#7C88A8]">
              Sem eventos registrados nesta etiqueta ainda. Bipe ou altere o status para iniciar o
              rastreamento.
            </p>
          ) : (
            <ul className="divide-y divide-[#EEF2FA] max-h-40 overflow-y-auto">
              {history.map((h) => (
                <li key={h.id} className="py-1.5 flex items-start justify-between gap-2 text-[0.72rem]">
                  <div>
                    <span className="font-semibold text-[#0E1A3B]">{h.acao}</span>
                    <span className="text-[#526082]"> · {h.detalhe}</span>
                  </div>
                  <span className="text-[#7C88A8] shrink-0 ld-tabular">
                    {formatDateBR(h.data)} · {h.usuario}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </UiModal>
  );
};

export const RegisterDamageModal: React.FC<{
  open: boolean;
  products: CatalogItem[];
  initialProductId?: string;
  initialUnitId?: string;
  initialType?: 'conserto' | 'descarte';
  actorName: string;
  onClose: () => void;
  onSubmit: (payload: {
    productId: string;
    unitId?: string;
    tipo: 'conserto' | 'descarte';
    quantidade: number;
    custoCents: number;
    responsavel: string;
    observacao: string;
    deductStock: boolean;
  }) => void;
}> = ({
  open,
  products,
  initialProductId,
  initialUnitId,
  initialType = 'conserto',
  actorName,
  onClose,
  onSubmit,
}) => {
  const [productId, setProductId] = useState(initialProductId || products[0]?.id || '');
  const [unitId, setUnitId] = useState(initialUnitId || '');
  const [tipo, setTipo] = useState<'conserto' | 'descarte'>(initialType);
  const [quantidade, setQuantidade] = useState(1);
  const [custoTexto, setCustoTexto] = useState('0,00');
  const [responsavel, setResponsavel] = useState(actorName);
  const [observacao, setObservacao] = useState('');
  const [deductStock, setDeductStock] = useState(initialType === 'descarte');

  const canAdjustStock = hasSensitivePermission('ajustarEstoque');

  useEffect(() => {
    if (!open) return;
    setProductId(initialProductId || products[0]?.id || '');
    setUnitId(initialUnitId || '');
    setTipo(initialType);
    setQuantidade(1);
    setCustoTexto('0,00');
    setResponsavel(actorName);
    setObservacao('');
    setDeductStock(initialType === 'descarte');
  }, [open, initialProductId, initialUnitId, initialType, actorName, products]);

  const selectedProduct = products.find((p) => p.id === productId);
  const units = selectedProduct?.unidades ?? [];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) return;
    onSubmit({
      productId,
      unitId: unitId || undefined,
      tipo,
      quantidade: Math.max(1, Math.round(quantidade || 1)),
      custoCents: Math.max(0, parseBRLToCents(custoTexto) ?? 0),
      responsavel: responsavel.trim() || actorName,
      observacao:
        observacao.trim() ||
        (tipo === 'descarte'
          ? 'Baixa patrimonial definitiva'
          : 'Conserto patrimonial registrado'),
      deductStock: tipo === 'descarte' && deductStock && canAdjustStock,
    });
  };

  return (
    <UiModal
      open={open}
      title="Registrar Conserto ou Baixa Patrimonial"
      subtitle="Abra uma ordem de conserto ou registre a baixa definitiva de peças do acervo."
      onClose={onClose}
      maxWidthClass="max-w-[36rem]"
    >
      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Produto do acervo
            </label>
            <select
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                setUnitId('');
              }}
              className="w-full h-9 rounded-lg border border-[#CED8EC] bg-white px-2.5 text-[0.76rem] text-[#0E1A3B]"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} · {p.nome} (Estoque: {p.estoqueTotal})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Tipo de ocorrência
            </label>
            <select
              value={tipo}
              onChange={(e) => {
                const next = e.target.value as 'conserto' | 'descarte';
                setTipo(next);
                setDeductStock(next === 'descarte');
              }}
              className="w-full h-9 rounded-lg border border-[#CED8EC] bg-white px-2.5 text-[0.76rem] text-[#0E1A3B]"
            >
              <option value="conserto">Enviar para Conserto</option>
              <option value="descarte">Baixa Definitiva / Perda</option>
            </select>
          </div>

          <div>
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Etiqueta individual (opcional)
            </label>
            <select
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value);
                if (e.target.value) setQuantidade(1);
              }}
              className="w-full h-9 rounded-lg border border-[#CED8EC] bg-white px-2.5 text-[0.76rem] text-[#0E1A3B]"
            >
              <option value="">Sem etiqueta específica (lote)</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.numeroPatrimonio} ({UNIT_STATUS_META[u.status].label})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Quantidade
            </label>
            <input
              type="number"
              min={1}
              value={quantidade}
              disabled={Boolean(unitId)}
              onChange={(e) => setQuantidade(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem] ld-tabular disabled:bg-[#F1F5FC]"
            />
          </div>

          <div>
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Custo / Prejuízo estimado (R$)
            </label>
            <input
              type="text"
              value={custoTexto}
              onChange={(e) => setCustoTexto(e.target.value)}
              placeholder="0,00"
              className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem] ld-tabular"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Responsável / Fornecedor de conserto
            </label>
            <input
              type="text"
              value={responsavel}
              onChange={(e) => setResponsavel(e.target.value)}
              className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[0.72rem] font-semibold text-[#526082] mb-1">
              Motivo / Descrição da avaria
            </label>
            <input
              type="text"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: Perna trincada no transporte, vidro lascado, desgaste..."
              className="w-full h-9 rounded-lg border border-[#CED8EC] px-2.5 text-[0.76rem]"
            />
          </div>
        </div>

        {tipo === 'descarte' && canAdjustStock && (
          <label className="flex items-center gap-2 rounded-lg border border-[#FEE2E2] bg-[#FEF2F2] px-3 py-2 text-[0.74rem] text-[#991B1B] cursor-pointer">
            <input
              type="checkbox"
              checked={deductStock}
              onChange={(e) => setDeductStock(e.target.checked)}
            />
            <span>Descontar esta quantidade do estoque total do produto imediatamente</span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#DCE3F2]">
          <UiButton type="button" variant="outline" size="sm" onClick={onClose}>
            Cancelar
          </UiButton>
          <UiButton type="submit" variant={tipo === 'descarte' ? 'danger' : 'primary'} size="sm">
            <ClipboardCheck className="w-3.5 h-3.5" />
            {tipo === 'descarte' ? 'Confirmar Baixa' : 'Registrar Conserto'}
          </UiButton>
        </div>
      </form>
    </UiModal>
  );
};
