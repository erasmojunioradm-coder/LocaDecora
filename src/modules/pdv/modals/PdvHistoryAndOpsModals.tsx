import React, { useEffect, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { UiButton, UiInput, UiModal, UiSelect } from '../../../shared/ui';
import { formatBRL } from '../../../shared/utils/money';
import { logPermissionDenial } from '../../acesso/permissions';
import type { CatalogItem } from '../../catalogo/types';
import type { RentalContract } from '../../locacao/types';
import { playPdvBeep } from '../pdvSound';
import type { PdvPaymentMethod, PdvSale } from '../types';

export const PdvHistoryModal: React.FC<{
  open: boolean;
  sales: PdvSale[];
  onClose: () => void;
  onStartExchange: (sale: PdvSale) => void;
  onStartRefund: (sale: PdvSale) => void;
}> = ({ open, sales, onClose, onStartExchange, onStartRefund }) => (
  <UiModal open={open} title="Histórico de vendas, trocas e estornos" onClose={onClose}>
    <div className="divide-y divide-[#F1F5FC] max-h-[22rem] overflow-auto">
      {sales.map((s) => (
        <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-[0.76rem]">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-[#0E1A3B]">
              {s.numero} · {s.clienteNome}
            </p>
            <p className="text-[0.68rem] text-[#526082]">
              {s.dataHora} · {formatBRL(s.totalCents)} · {s.status}
              {s.trocas && s.trocas.length > 0 ? ` · ${s.trocas.length} troca(s)` : ''}
            </p>
          </div>
          {s.status === 'concluida' && (
            <div className="flex items-center gap-1.5 shrink-0">
              <UiButton
                size="sm"
                variant="secondary"
                onClick={() => onStartExchange(s)}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Trocar item
              </UiButton>
              <UiButton
                size="sm"
                variant="secondary"
                onClick={() => onStartRefund(s)}
              >
                Estornar
              </UiButton>
            </div>
          )}
        </div>
      ))}
      {sales.length === 0 && (
        <p className="py-6 text-center text-[#7C88A8] text-[0.78rem]">
          Nenhuma venda registrada neste turno.
        </p>
      )}
    </div>
  </UiModal>
);

export const PdvExchangeModal: React.FC<{
  target: PdvSale | null;
  catalog: CatalogItem[];
  availableByProductId: Map<string, number>;
  actorName: string;
  currentUserId: string | null;
  requiresPin: boolean;
  verifyUserPin: (userId: string, pin: string) => boolean;
  exchangeSaleItem: (input: {
    saleId: string;
    oldProductId: string;
    newProductId: string;
    quantidade: number;
    metodoDiferenca: PdvPaymentMethod;
    motivo: string;
    operador: string;
  }) => { ok: boolean; error?: string };
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({
  target,
  catalog,
  availableByProductId,
  actorName,
  currentUserId,
  requiresPin,
  verifyUserPin,
  exchangeSaleItem,
  onClose,
  onNotify,
}) => {
  const [exchangeOldProductId, setExchangeOldProductId] = useState('');
  const [exchangeNewProductId, setExchangeNewProductId] = useState('');
  const [exchangeQty, setExchangeQty] = useState(1);
  const [exchangeMethod, setExchangeMethod] = useState<PdvPaymentMethod>('pix');
  const [exchangeReason, setExchangeReason] = useState('');
  const [exchangePin, setExchangePin] = useState('');

  useEffect(() => {
    if (!target) {
      setExchangePin('');
      return;
    }
    const firstLine = target.itens[0];
    const firstReplacement = catalog.find(
      (p) =>
        p.id !== firstLine?.productId &&
        (p.tipo === 'servico' || (availableByProductId.get(p.id) ?? 0) > 0)
    );
    setExchangeOldProductId(firstLine?.productId ?? '');
    setExchangeNewProductId(firstReplacement?.id ?? '');
    setExchangeQty(1);
    setExchangeMethod('pix');
    setExchangeReason('');
    setExchangePin('');
  }, [target, catalog, availableByProductId]);

  const handleClose = () => {
    setExchangePin('');
    onClose();
  };

  return (
    <UiModal
      open={Boolean(target)}
      title={target ? `Trocar item · ${target.numero}` : 'Trocar item'}
      subtitle={
        target
          ? `${target.clienteNome} · Ajuste automático de estoque e diferença em centavos`
          : ''
      }
      onClose={handleClose}
    >
      {target && (() => {
        const oldLine =
          target.itens.find((i) => i.productId === exchangeOldProductId) ?? target.itens[0];
        const newCandidates = catalog.filter((p) => {
          if (!oldLine || p.id === oldLine.productId) return false;
          return p.tipo === 'servico' || (availableByProductId.get(p.id) ?? 0) > 0;
        });
        const newProd =
          newCandidates.find((p) => p.id === exchangeNewProductId) ?? newCandidates[0];
        const maxQty = oldLine?.quantidade ?? 1;
        const clampedQty = Math.max(1, Math.min(maxQty, Math.floor(exchangeQty || 1)));
        const newUnitPriceCents = newProd
          ? newProd.precoVendaCents > 0
            ? newProd.precoVendaCents
            : newProd.valorLocacaoCents
          : 0;
        const diffCents =
          oldLine && newProd ? (newUnitPriceCents - oldLine.valorUnitarioCents) * clampedQty : 0;

        return (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_7rem] gap-2">
              <UiSelect
                label="Item devolvido pelo cliente"
                value={oldLine?.productId ?? ''}
                onChange={(e) => {
                  setExchangeOldProductId(e.target.value);
                  setExchangeQty(1);
                }}
                options={target.itens.map((i) => ({
                  value: i.productId,
                  label: `${i.nome} (${i.quantidade} un · ${formatBRL(i.valorUnitarioCents)})`,
                }))}
              />
              <UiInput
                label={`Qtd (máx ${maxQty})`}
                type="number"
                min={1}
                max={maxQty}
                value={String(clampedQty)}
                onChange={(e) =>
                  setExchangeQty(Math.max(1, Math.min(maxQty, Number(e.target.value) || 1)))
                }
              />
            </div>

            <UiSelect
              label="Novo item entregue na troca"
              value={newProd?.id ?? ''}
              onChange={(e) => setExchangeNewProductId(e.target.value)}
              options={
                newCandidates.length > 0
                  ? newCandidates.map((p) => {
                      const price = p.precoVendaCents > 0 ? p.precoVendaCents : p.valorLocacaoCents;
                      const avail = availableByProductId.get(p.id) ?? 0;
                      return {
                        value: p.id,
                        label: `${p.codigo} · ${p.nome} (${formatBRL(price)}${p.tipo === 'servico' ? '' : ` · Disp.: ${avail}`})`,
                      };
                    })
                  : [{ value: '', label: 'Nenhum produto disponível com estoque' }]
              }
            />

            <div className="rounded-xl bg-[#F5F8FE] border border-[#DCE3F2] p-3 flex items-center justify-between text-[0.78rem]">
              <span className="text-[#526082] font-semibold">
                {diffCents > 0
                  ? 'Diferença a cobrar do cliente'
                  : diffCents < 0
                  ? 'Diferença a devolver ao cliente'
                  : 'Mesmo valor (sem diferença financeira)'}
              </span>
              <strong
                className={`text-[0.95rem] ld-tabular ${
                  diffCents > 0
                    ? 'text-[#163BB8]'
                    : diffCents < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#15803D]'
                }`}
              >
                {diffCents === 0
                  ? 'R$ 0,00'
                  : `${diffCents > 0 ? '+' : '-'} ${formatBRL(Math.abs(diffCents))}`}
              </strong>
            </div>

            {diffCents !== 0 && (
              <UiSelect
                label={
                  diffCents > 0
                    ? 'Forma de recebimento da diferença'
                    : 'Forma de devolução da diferença'
                }
                value={exchangeMethod}
                onChange={(e) => setExchangeMethod(e.target.value as PdvPaymentMethod)}
                options={[
                  { value: 'pix', label: 'Pix' },
                  { value: 'dinheiro', label: 'Dinheiro (movimenta caixa aberto)' },
                  { value: 'debito', label: 'Cartão Débito' },
                  { value: 'credito', label: 'Cartão Crédito' },
                  { value: 'vale_cliente', label: 'Crédito / Vale do cliente' },
                ]}
              />
            )}

            <UiInput
              label="Motivo da troca"
              placeholder="Ex.: cliente preferiu outra cor ou tamanho"
              value={exchangeReason}
              onChange={(e) => setExchangeReason(e.target.value)}
            />

            {requiresPin && (
              <UiInput
                label="PIN do operador (4 dígitos)"
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder="Digite seu PIN"
                value={exchangePin}
                onChange={(e) => setExchangePin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
            )}

            <div className="flex justify-end gap-2">
              <UiButton variant="secondary" onClick={handleClose}>
                Cancelar
              </UiButton>
              <UiButton
                variant="gold"
                disabled={!oldLine || !newProd}
                onClick={() => {
                  if (!oldLine || !newProd) return;
                  if (requiresPin) {
                    if (!currentUserId || !verifyUserPin(currentUserId, exchangePin)) {
                      logPermissionDenial(
                        'Troca de item no PDV',
                        `Venda ${target.numero} · PIN inválido por ${actorName}`
                      );
                      onNotify('PIN inválido. Confirme com seu PIN de 4 dígitos.', 'warning');
                      return;
                    }
                  }
                  const res = exchangeSaleItem({
                    saleId: target.id,
                    oldProductId: oldLine.productId,
                    newProductId: newProd.id,
                    quantidade: clampedQty,
                    metodoDiferenca: exchangeMethod,
                    motivo: exchangeReason,
                    operador: actorName,
                  });
                  if (!res.ok) {
                    onNotify(res.error || 'Não foi possível concluir a troca.', 'warning');
                    return;
                  }
                  onNotify(
                    `Troca concluída na ${target.numero}! Estoque atualizado automaticamente.`,
                    'success'
                  );
                  handleClose();
                }}
              >
                Confirmar troca
              </UiButton>
            </div>
          </div>
        );
      })()}
    </UiModal>
  );
};

export const PdvRefundModal: React.FC<{
  target: PdvSale | null;
  actorName: string;
  currentUserId: string | null;
  requiresPin: boolean;
  verifyUserPin: (userId: string, pin: string) => boolean;
  refundSale: (
    saleId: string,
    motivo: string,
    operador: string
  ) => { ok: boolean; error?: string };
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({
  target,
  actorName,
  currentUserId,
  requiresPin,
  verifyUserPin,
  refundSale,
  onClose,
  onNotify,
}) => {
  const [refundPin, setRefundPin] = useState('');

  useEffect(() => {
    setRefundPin('');
  }, [target]);

  const handleClose = () => {
    setRefundPin('');
    onClose();
  };

  return (
    <UiModal
      open={Boolean(target)}
      title={target ? `Confirmar estorno · ${target.numero}` : 'Confirmar estorno'}
      subtitle={target ? `${target.clienteNome} · ${formatBRL(target.totalCents)}` : ''}
      onClose={handleClose}
    >
      {target && (
        <div className="space-y-3">
          <p className="text-[0.78rem] text-[#526082]">
            Ao confirmar, a venda será estornada e os produtos retornarão ao estoque.
          </p>
          {requiresPin && (
            <UiInput
              label="PIN do operador (4 dígitos)"
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="Digite seu PIN"
              value={refundPin}
              onChange={(e) => setRefundPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          )}
          <div className="flex justify-end gap-2">
            <UiButton variant="secondary" onClick={handleClose}>
              Cancelar
            </UiButton>
            <UiButton
              variant="gold"
              onClick={() => {
                if (requiresPin) {
                  if (!currentUserId || !verifyUserPin(currentUserId, refundPin)) {
                    logPermissionDenial(
                      'Estorno de venda PDV',
                      `Venda ${target.numero} · PIN inválido por ${actorName}`
                    );
                    onNotify('PIN inválido. Confirme com seu PIN de 4 dígitos.', 'warning');
                    return;
                  }
                }
                const refundRes = refundSale(target.id, 'Estorno no balcão', actorName);
                if (!refundRes.ok) {
                  onNotify(refundRes.error || 'Não foi possível estornar a venda.', 'warning');
                  return;
                }
                onNotify(`Venda ${target.numero} estornada e estoque devolvido!`, 'warning');
                handleClose();
              }}
            >
              Confirmar estorno
            </UiButton>
          </div>
        </div>
      )}
    </UiModal>
  );
};

export const PdvRentalBalanceModal: React.FC<{
  open: boolean;
  rentalsOpen: RentalContract[];
  actorName: string;
  receiveRentalBalance: (
    rentalId: string,
    metodo: 'pix' | 'dinheiro' | 'debito' | 'credito',
    operador: string
  ) => { ok: boolean; error?: string };
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ open, rentalsOpen, actorName, receiveRentalBalance, onClose, onNotify }) => {
  const [selectedRentalId, setSelectedRentalId] = useState(rentalsOpen[0]?.id ?? '');
  const [rentalPayMethod, setRentalPayMethod] = useState<'pix' | 'dinheiro' | 'debito' | 'credito'>('pix');

  useEffect(() => {
    if (open) {
      if (!rentalsOpen.some((r) => r.id === selectedRentalId)) {
        setSelectedRentalId(rentalsOpen[0]?.id ?? '');
      }
      setRentalPayMethod('pix');
    }
  }, [open, rentalsOpen, selectedRentalId]);

  return (
    <UiModal open={open} title="Receber saldo de locação no PDV" onClose={onClose}>
      <div className="space-y-3">
        {rentalsOpen.length > 0 ? (
          <>
            <UiSelect
              label="Locação com saldo em aberto"
              value={selectedRentalId}
              onChange={(e) => setSelectedRentalId(e.target.value)}
              options={rentalsOpen.map((r) => ({
                value: r.id,
                label: `${r.numero} · ${r.clienteNome} (Saldo ${formatBRL(r.saldoCents)})`,
              }))}
            />
            <UiSelect
              label="Forma de pagamento"
              value={rentalPayMethod}
              onChange={(e) =>
                setRentalPayMethod(e.target.value as 'pix' | 'dinheiro' | 'debito' | 'credito')
              }
              options={[
                { value: 'pix', label: 'Pix' },
                { value: 'dinheiro', label: 'Dinheiro (soma no caixa aberto)' },
                { value: 'debito', label: 'Cartão Débito' },
                { value: 'credito', label: 'Cartão Crédito' },
              ]}
            />
            <UiButton
              variant="gold"
              onClick={() => {
                const targetId = selectedRentalId || rentalsOpen[0]?.id || '';
                const res = receiveRentalBalance(targetId, rentalPayMethod, actorName);
                if (res.ok) {
                  playPdvBeep('success');
                  onNotify(
                    rentalPayMethod === 'dinheiro'
                      ? 'Saldo da locação quitado em dinheiro e somado ao caixa aberto!'
                      : 'Saldo da locação quitado no PDV!',
                    'success'
                  );
                  onClose();
                } else {
                  playPdvBeep('error');
                  onNotify(res.error || 'Erro ao quitar', 'warning');
                }
              }}
            >
              {rentalPayMethod === 'dinheiro'
                ? 'Quitar saldo em dinheiro'
                : rentalPayMethod === 'pix'
                ? 'Quitar saldo via Pix'
                : 'Quitar saldo no cartão'}
            </UiButton>
          </>
        ) : (
          <p className="text-[0.8rem] text-[#526082]">
            Nenhuma locação com saldo pendente no momento.
          </p>
        )}
      </div>
    </UiModal>
  );
};
