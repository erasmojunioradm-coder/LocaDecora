import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { UiButton, UiCard, UiInput, UiStatusTag, requestConfirmDelete } from '../../shared/ui';
import { formatBRL, parseBRLToCents } from '../../shared/utils/money';
import { useAccessStore } from '../acesso/accessStore';
import {
  logPermissionDenial,
  useMaxDiscountPercent,
  useSensitivePermission,
  validateDiscount,
} from '../acesso/permissions';
import { useCatalogStore } from '../catalogo/catalogStore';
import { useCustomersStore } from '../clientes/customersStore';
import { useStockStore } from '../estoque/stockStore';
import { useAdvancedRentalsStore } from '../locacao/advanced/advancedStore';
import { useRentalsStore } from '../locacao/rentalsStore';
import { getPdvAvailableStock, usePdvStore } from './pdvStore';
import { isPdvSoundEnabled, playPdvBeep, setPdvSoundEnabled } from './pdvSound';
import { filterPdvProducts, resolvePdvScan } from './pdvSearch';
import { PdvCashModal, type PdvCashModalMode } from './modals/PdvCashModal';
import { PdvPaymentModal } from './modals/PdvPaymentModal';
import { PdvReceiptModal } from './modals/PdvReceiptModal';
import {
  PdvExchangeModal,
  PdvHistoryModal,
  PdvRefundModal,
  PdvRentalBalanceModal,
} from './modals/PdvHistoryAndOpsModals';
import type { PdvCartItem, PdvPaymentLine, PdvSale } from './types';

export const PdvView: React.FC<{
  actorName: string;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ actorName, onNotify }) => {
  const company = useAccessStore((s) => s.company);
  const printFormat = useAccessStore((s) => s.printFormat);
  const printHeader = useAccessStore((s) => s.printHeader);
  const printFooter = useAccessStore((s) => s.printFooter);
  const currentUserId = useAccessStore((s) => s.currentUserId);
  const usersCount = useAccessStore((s) => s.users.length);
  const verifyUserPin = useAccessStore((s) => s.verifyUserPin);
  const requiresPin = usersCount > 0;
  const catalog = useCatalogStore((s) => s.items).filter((i) => !i.excluidoEm);
  const customers = useCustomersStore((s) => s.customers);
  const rentals = useRentalsStore((s) => s.rentals);
  const rentalsOpen = rentals.filter((r) => r.saldoCents > 0);
  const maintenanceOrders = useStockStore((s) => s.maintenanceOrders);
  const optionHolds = useAdvancedRentalsStore((s) => s.optionHolds);

  const {
    register,
    sales,
    suspended,
    openRegister,
    addCashMovement,
    getExpectedRegisterCashBreakdown,
    closeRegister,
    completeSale,
    refundSale,
    exchangeSaleItem,
    suspendSale,
    removeSuspended,
    receiveRentalBalance,
  } = usePdvStore();

  const searchRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<PdvCartItem[]>([]);
  const [clienteNome, setClienteNome] = useState('Consumidor balcão');
  const [descontoReais, setDescontoReais] = useState('0');
  const [notaExterna, setNotaExterna] = useState('');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(isPdvSoundEnabled);
  const [editingDiscountId, setEditingDiscountId] = useState<string | null>(null);
  const [editingDiscountText, setEditingDiscountText] = useState('');

  const canCloseRegister = useSensitivePermission('fecharCaixa');
  const maxDiscountPercent = useMaxDiscountPercent();

  // Estados de abertura/fechamento dos modais
  const [cashModal, setCashModal] = useState<PdvCashModalMode>(null);
  const [refundSaleTarget, setRefundSaleTarget] = useState<PdvSale | null>(null);
  const [exchangeTarget, setExchangeTarget] = useState<PdvSale | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [receiptSale, setReceiptSale] = useState<PdvSale | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rentalBalanceOpen, setRentalBalanceOpen] = useState(false);

  const cashBreakdown = getExpectedRegisterCashBreakdown();

  const availableByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of catalog) {
      map.set(item.id, getPdvAvailableStock(item));
    }
    return map;
  }, [catalog, rentals, maintenanceOrders, optionHolds]);

  const filteredProducts = useMemo(
    () => filterPdvProducts(catalog, query, 12),
    [catalog, query]
  );

  const itemDiscountsCents = cart.reduce((s, i) => s + Math.max(0, i.descontoCents), 0);
  const grossSubtotalCents = cart.reduce((s, i) => s + i.valorUnitarioCents * i.quantidade, 0);
  const subtotalCents = Math.max(0, grossSubtotalCents - itemDiscountsCents);
  const descontoCents = Math.round((Number(descontoReais.replace(',', '.')) || 0) * 100);
  const totalCents = Math.max(0, subtotalCents - Math.max(0, descontoCents));
  const cartDiscountCheck = validateDiscount(
    itemDiscountsCents + Math.max(0, descontoCents),
    grossSubtotalCents
  );

  const clearCartState = () => {
    setCart([]);
    setEditingDiscountId(null);
    setEditingDiscountText('');
  };

  const validateCartStock = (itemsToCheck: PdvCartItem[]): string | null => {
    for (const item of itemsToCheck) {
      const prod = catalog.find((x) => x.id === item.productId);
      if (!prod) return `Produto "${item.nome}" não está mais disponível.`;
      if (prod.tipo === 'servico') continue;
      const avail = getPdvAvailableStock(prod);
      if (item.quantidade > avail) {
        return `Estoque insuficiente para ${prod.nome}: disponível ${avail} un, no carrinho ${item.quantidade} un.`;
      }
    }
    return null;
  };

  const addToCart = (productId: string) => {
    const p = catalog.find((x) => x.id === productId);
    if (!p) return;
    const avail = availableByProductId.get(p.id) ?? getPdvAvailableStock(p);
    const currentQty = cart.find((i) => i.productId === p.id)?.quantidade ?? 0;

    if (p.tipo !== 'servico') {
      if (avail <= 0) {
        playPdvBeep('error');
        onNotify(`${p.nome} está sem estoque disponível para venda.`, 'warning');
        return;
      }
      if (currentQty + 1 > avail) {
        playPdvBeep('error');
        onNotify(
          `Quantidade máxima disponível atingida (${avail} un) para ${p.nome}.`,
          'warning'
        );
        return;
      }
    }

    const price = p.precoVendaCents > 0 ? p.precoVendaCents : p.valorLocacaoCents;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === p.id);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantidade: item.quantidade + 1 } : item
        );
      }
      return [
        ...prev,
        {
          productId: p.id,
          codigo: p.codigo,
          nome: p.nome,
          quantidade: 1,
          valorUnitarioCents: price,
          descontoCents: 0,
        },
      ];
    });
    playPdvBeep('item');
  };

  const setCartItemQuantity = (productId: string, rawQty: number) => {
    if (!Number.isFinite(rawQty)) return;
    const rounded = Math.round(rawQty);
    if (rounded <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    const p = catalog.find((x) => x.id === productId);
    if (!p) return;
    const avail = availableByProductId.get(p.id) ?? getPdvAvailableStock(p);
    if (p.tipo !== 'servico' && rounded > avail) {
      playPdvBeep('error');
      onNotify(
        `Estoque insuficiente para ${p.nome}: máximo disponível é ${avail} un.`,
        'warning'
      );
      setCart((prev) =>
        prev
          .map((i) => {
            if (i.productId !== productId) return i;
            const nextQty = Math.max(0, avail);
            return {
              ...i,
              quantidade: nextQty,
              descontoCents: Math.min(i.descontoCents, i.valorUnitarioCents * nextQty),
            };
          })
          .filter((i) => i.quantidade > 0)
      );
      return;
    }
    setCart((prev) =>
      prev.map((i) =>
        i.productId === productId
          ? {
              ...i,
              quantidade: rounded,
              descontoCents: Math.min(i.descontoCents, i.valorUnitarioCents * rounded),
            }
          : i
      )
    );
  };

  const applyCartItemDiscount = (productId: string, rawText: string) => {
    const trimmed = rawText.trim();
    const parsed = trimmed === '' ? 0 : parseBRLToCents(trimmed);
    if (parsed === null || parsed < 0) {
      playPdvBeep('error');
      onNotify('Informe um desconto válido em reais (ex.: 5,00).', 'warning');
      return;
    }
    const target = cart.find((i) => i.productId === productId);
    if (!target) return;
    const maxItemCents = target.valorUnitarioCents * target.quantidade;
    const clamped = Math.min(parsed, maxItemCents);
    if (parsed > maxItemCents) {
      onNotify(`Desconto ajustado ao valor máximo do item (${formatBRL(maxItemCents)}).`, 'info');
    }
    setCart((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, descontoCents: clamped } : i))
    );
    setEditingDiscountId(null);
    setEditingDiscountText('');
  };

  const openPaymentModal = () => {
    if (!cartDiscountCheck.ok) {
      onNotify(
        cartDiscountCheck.error || 'Desconto informado excede o limite permitido.',
        'warning'
      );
      return;
    }
    const stockErr = validateCartStock(cart);
    if (stockErr) {
      onNotify(stockErr, 'warning');
      return;
    }
    setPayOpen(true);
  };

  const handleResumeFirstSuspended = () => {
    if (!suspended.length) return;
    const s = removeSuspended(suspended[0].id);
    if (!s) return;
    const adjustedItems: PdvCartItem[] = [];
    let hadAdjustment = false;
    for (const item of s.itens) {
      const prod = catalog.find((p) => p.id === item.productId);
      if (!prod) {
        hadAdjustment = true;
        continue;
      }
      const avail = availableByProductId.get(prod.id) ?? getPdvAvailableStock(prod);
      if (prod.tipo !== 'servico' && item.quantidade > avail) {
        hadAdjustment = true;
        if (avail > 0) adjustedItems.push({ ...item, quantidade: avail });
      } else {
        adjustedItems.push(item);
      }
    }
    setCart(adjustedItems);
    setClienteNome(s.clienteNome);
    setDescontoReais((s.descontoGeralCents / 100).toFixed(2));
    setEditingDiscountId(null);
    setEditingDiscountText('');
    onNotify(
      hadAdjustment
        ? 'Venda retomada com quantidades ajustadas ao estoque atual.'
        : 'Venda retomada!',
      hadAdjustment ? 'warning' : 'info'
    );
  };

  // Atalhos de teclado do balcão
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        if (cart.length > 0) {
          suspendSale(`Venda ${clienteNome}`, cart, clienteNome, descontoCents);
          clearCartState();
          onNotify('Venda suspensa com sucesso!', 'info');
        } else if (suspended.length > 0) {
          handleResumeFirstSuspended();
        }
      } else if (e.key === 'F4' && cart.length > 0) {
        e.preventDefault();
        openPaymentModal();
      } else if (e.key === 'F6') {
        e.preventDefault();
        setRentalBalanceOpen(true);
      } else if (e.key === 'F8') {
        e.preventDefault();
        clearCartState();
      } else if (e.key === 'F9' && cart.length > 0) {
        e.preventDefault();
        suspendSale(`Venda ${clienteNome}`, cart, clienteNome, descontoCents);
        clearCartState();
        onNotify('Venda suspensa com sucesso!', 'info');
      } else if (e.key === 'Escape') {
        if (exchangeTarget) {
          setExchangeTarget(null);
        } else if (refundSaleTarget) {
          setRefundSaleTarget(null);
        } else if (cashModal) {
          setCashModal(null);
        } else if (payOpen) {
          setPayOpen(false);
        } else if (receiptSale) {
          setReceiptSale(null);
        } else if (rentalBalanceOpen) {
          setRentalBalanceOpen(false);
        } else if (historyOpen) {
          setHistoryOpen(false);
        } else if (editingDiscountId) {
          setEditingDiscountId(null);
          setEditingDiscountText('');
        } else if (query) {
          setQuery('');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    cart,
    clienteNome,
    descontoCents,
    onNotify,
    suspendSale,
    suspended,
    totalCents,
    catalog,
    exchangeTarget,
    refundSaleTarget,
    cashModal,
    payOpen,
    receiptSale,
    rentalBalanceOpen,
    historyOpen,
    editingDiscountId,
    query,
  ]);

  const handleFinalizeSale = (pagamentos: PdvPaymentLine[]) => {
    const stockErr = validateCartStock(cart);
    if (stockErr) {
      playPdvBeep('error');
      onNotify(stockErr, 'warning');
      setPayOpen(false);
      return;
    }

    const res = completeSale({
      operador: actorName,
      vendedor: actorName,
      vendedorId: currentUserId ?? undefined,
      clienteNome,
      itens: cart,
      descontoGeralCents: descontoCents,
      pagamentos,
      notaExterna,
    });
    if (!res.ok || !res.sale) {
      playPdvBeep('error');
      onNotify(res.error || 'Não foi possível finalizar.', 'warning');
      return;
    }
    playPdvBeep('success');
    setPayOpen(false);
    clearCartState();
    setNotaExterna('');
    setDescontoReais('0');
    setReceiptSale(res.sale);
    onNotify(`Venda ${res.sale.numero} finalizada! Estoque atualizado.`, 'success');
  };

  return (
    <div className="w-full h-full flex flex-col gap-2.5 p-3 lg:p-[1.15rem] min-h-0 overflow-y-auto lg:overflow-hidden bg-[#F1F5FC]">
      {/* Topo do PDV */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 lg:gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#E7F8EE] border border-[#BBF7D0] flex items-center justify-center shrink-0">
            <ShoppingCart className="w-5 h-5 text-[#15803D]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[1.2rem] font-bold text-[#0E1A3B]">PDV · Vendas</h1>
              <UiStatusTag
                label={register?.status === 'aberto' ? 'Caixa aberto' : 'Caixa fechado'}
                bg={register?.status === 'aberto' ? '#E7F8EE' : '#FEE2E2'}
                color={register?.status === 'aberto' ? '#15803D' : '#B91C1C'}
              />
            </div>
            <p className="text-[0.72rem] text-[#526082]">
              Frente de caixa rápida · NFC-e não integra esta versão (use campo opcional de nota externa).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <UiButton
            size="sm"
            variant="secondary"
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Desativar som de bip do PDV' : 'Ativar som de bip do PDV'}
            title={soundEnabled ? 'Som de bip ligado (clique para silenciar)' : 'Som de bip desligado (clique para ativar)'}
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              setPdvSoundEnabled(next);
              if (next) playPdvBeep('item', true);
            }}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[#15803D]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-[#7C88A8]" />
            )}
            <span className="hidden xl:inline">{soundEnabled ? 'Bip' : 'Mudo'}</span>
          </UiButton>
          <UiButton size="sm" variant="secondary" onClick={() => setRentalBalanceOpen(true)}>
            <Banknote className="w-3.5 h-3.5" />
            Receber locação (F6)
          </UiButton>
          <UiButton size="sm" variant="secondary" onClick={() => setHistoryOpen(true)}>
            <RotateCcw className="w-3.5 h-3.5" />
            Histórico ({sales.length})
          </UiButton>
          {register?.status === 'aberto' ? (
            <>
              <UiButton size="sm" variant="secondary" onClick={() => setCashModal('mov')}>
                Sangria / Suprimento
              </UiButton>
              <UiButton
                size="sm"
                variant="secondary"
                disabled={!canCloseRegister}
                title={
                  canCloseRegister
                    ? 'Fechar o caixa do turno atual'
                    : 'Seu perfil não possui permissão para fechar o caixa.'
                }
                onClick={() => {
                  if (!canCloseRegister) {
                    logPermissionDenial('Fechar caixa', `Tentativa no PDV por ${actorName}`);
                    onNotify('Seu perfil não possui permissão para fechar o caixa.', 'warning');
                    return;
                  }
                  setCashModal('fechar');
                }}
              >
                Fechar caixa
              </UiButton>
            </>
          ) : (
            <UiButton size="sm" variant="gold" onClick={() => setCashModal('abrir')}>
              <Wallet className="w-3.5 h-3.5" />
              Abrir caixa
            </UiButton>
          )}
        </div>
      </div>

      {/* Área principal responsiva (fixa em telas lg+) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_23rem] gap-3 lg:overflow-hidden">
        {/* Esquerda: Busca + Grade */}
        <UiCard className="p-3 lg:p-3.5 flex flex-col gap-2.5 min-h-[16rem] lg:min-h-0 overflow-hidden">
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#7C88A8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const trimmed = query.trim();
                    if (!trimmed) return;
                    const resolution = resolvePdvScan(catalog, trimmed);
                    if (resolution.status === 'matched') {
                      addToCart(resolution.item.id);
                      setQuery('');
                    } else if (resolution.status === 'ambiguous') {
                      playPdvBeep('error');
                      onNotify(
                        `Mais de um produto encontrado para "${trimmed}". Digite o código completo ou clique no item.`,
                        'warning'
                      );
                    } else {
                      playPdvBeep('error');
                      onNotify(`Nenhum produto encontrado para "${trimmed}".`, 'warning');
                    }
                  }
                }}
                placeholder="Bipe código/EAN/QR ou busque por nome (F2)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#CED8EC] bg-[#F5F8FE] text-[0.82rem] focus:bg-white focus:border-[#163BB8] focus:outline-none"
              />
            </div>
            {suspended.length > 0 && (
              <UiButton size="sm" variant="secondary" onClick={handleResumeFirstSuspended}>
                <PlayCircle className="w-3.5 h-3.5" />
                Retomar ({suspended.length})
              </UiButton>
            )}
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 overflow-auto content-start">
            {filteredProducts.map((p) => {
              const price = p.precoVendaCents > 0 ? p.precoVendaCents : p.valorLocacaoCents;
              const avail = availableByProductId.get(p.id) ?? getPdvAvailableStock(p);
              const outOfStock = p.tipo !== 'servico' && avail <= 0;
              const lowStockThreshold = Math.max(1, p.estoqueMinimo || 0);
              const lowStock = p.tipo !== 'servico' && !outOfStock && avail <= lowStockThreshold;
              const inCartQty = cart.find((i) => i.productId === p.id)?.quantidade ?? 0;
              const atCartLimit = p.tipo !== 'servico' && !outOfStock && inCartQty >= avail;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToCart(p.id)}
                  className={`text-left p-2.5 rounded-xl border transition-all flex flex-col justify-between gap-1 ${
                    outOfStock
                      ? 'border-[#E5E9F2] bg-[#F8FAFC] opacity-65 cursor-not-allowed'
                      : lowStock
                      ? 'border-[#FDE68A] bg-[#FFFBEB] hover:border-[#D97706] hover:bg-[#FEF3C7]/70 cursor-pointer'
                      : 'border-[#DCE3F2] bg-white hover:border-[#163BB8] hover:bg-[#F5F8FE] cursor-pointer'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5 text-[0.65rem] font-mono">
                      <span className="text-[#7C88A8] truncate">{p.codigo}</span>
                      {p.tipo === 'servico' ? (
                        <span className="text-[#526082] shrink-0">Serviço</span>
                      ) : outOfStock ? (
                        <span className="text-[#B91C1C] font-bold shrink-0">Sem estoque</span>
                      ) : lowStock ? (
                        <span className="inline-flex items-center gap-0.5 text-[#B45309] font-bold shrink-0">
                          <AlertTriangle className="w-3 h-3" />
                          Baixo ({avail})
                        </span>
                      ) : (
                        <span className="text-[#7C88A8] shrink-0">Disp.: {avail}</span>
                      )}
                    </div>
                    <p className="text-[0.79rem] font-bold text-[#0E1A3B] leading-tight line-clamp-2 mt-0.5">{p.nome}</p>
                  </div>
                  <div className="flex items-end justify-between gap-1.5">
                    <p className="text-[0.9rem] font-extrabold text-[#163BB8] ld-tabular">{formatBRL(price)}</p>
                    {atCartLimit && (
                      <span className="text-[0.62rem] font-bold text-[#B45309]">No limite</span>
                    )}
                    {!atCartLimit && inCartQty > 0 && (
                      <span className="text-[0.62rem] font-bold text-[#15803D] ld-tabular">
                        {inCartQty} no carrinho
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
            {filteredProducts.length === 0 && (
              <div className="col-span-full py-10 text-center text-[0.78rem] text-[#7C88A8]">
                Nenhum produto encontrado para essa busca.
              </div>
            )}
          </div>
        </UiCard>

        {/* Direita: Carrinho */}
        <UiCard className="p-3 lg:p-3.5 flex flex-col gap-2.5 min-h-[20rem] lg:min-h-0 overflow-hidden">
          <div className="flex items-center justify-between shrink-0">
            <h3 className="text-[0.9rem] font-bold text-[#0E1A3B]">
              Carrinho ({cart.reduce((s, i) => s + i.quantidade, 0)})
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (!cart.length) return;
                  suspendSale(`Venda ${clienteNome}`, cart, clienteNome, descontoCents);
                  clearCartState();
                  onNotify('Venda suspensa!', 'info');
                }}
                className="p-1.5 rounded-lg text-[#526082] hover:bg-[#F1F5FC] cursor-pointer"
                title="Suspender (F9)"
              >
                <PauseCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  requestConfirmDelete({
                    title: 'Limpar carrinho?',
                    message: 'Deseja realmente remover todos os itens do carrinho atual?',
                    confirmLabel: 'Sim, limpar',
                    onConfirm: clearCartState,
                  })
                }
                className="p-1.5 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                title="Limpar carrinho (F8)"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-auto divide-y divide-[#F1F5FC] border border-[#DCE3F2] rounded-xl">
            {cart.map((item) => {
              const prod = catalog.find((p) => p.id === item.productId);
              const isService = prod?.tipo === 'servico';
              const avail = prod
                ? (availableByProductId.get(prod.id) ?? getPdvAvailableStock(prod))
                : 0;
              const atLimit = !isService && item.quantidade >= avail;
              const lineGrossCents = item.valorUnitarioCents * item.quantidade;
              const lineNetCents = Math.max(0, lineGrossCents - Math.max(0, item.descontoCents));
              const isEditingDiscount = editingDiscountId === item.productId;
              return (
                <div key={item.productId} className="p-2 space-y-1.5 text-[0.76rem]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#0E1A3B] truncate">{item.nome}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[0.68rem] text-[#526082] ld-tabular">
                        <span>
                          {formatBRL(item.valorUnitarioCents)}/un{isService ? '' : ` · Disp.: ${avail}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditingDiscount) {
                              setEditingDiscountId(null);
                              setEditingDiscountText('');
                            } else {
                              setEditingDiscountId(item.productId);
                              setEditingDiscountText(
                                item.descontoCents > 0
                                  ? (item.descontoCents / 100).toFixed(2).replace('.', ',')
                                  : ''
                              );
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[0.64rem] font-bold transition-colors cursor-pointer ${
                            item.descontoCents > 0
                              ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                              : 'bg-[#F5F8FE] border-[#DCE3F2] text-[#163BB8] hover:border-[#163BB8]'
                          }`}
                          title="Aplicar desconto neste item"
                        >
                          <Tag className="w-2.5 h-2.5" />
                          {item.descontoCents > 0 ? `-${formatBRL(item.descontoCents)}` : 'Desc.'}
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setCartItemQuantity(item.productId, item.quantidade - 1)}
                          className="w-6 h-6 rounded border border-[#CED8EC] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={isService ? undefined : Math.max(1, avail)}
                          value={item.quantidade}
                          onChange={(e) => setCartItemQuantity(item.productId, Number(e.target.value))}
                          className="w-10 text-center font-bold ld-tabular rounded border border-[#CED8EC] py-0.5 text-[0.74rem]"
                        />
                        <button
                          type="button"
                          disabled={atLimit}
                          onClick={() => addToCart(item.productId)}
                          className="w-6 h-6 rounded border border-[#CED8EC] flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="text-[0.68rem] font-bold text-[#0E1A3B] ld-tabular">
                        {formatBRL(lineNetCents)}
                      </span>
                    </div>
                  </div>
                  {isEditingDiscount && (
                    <div className="flex items-center gap-1.5 bg-[#F5F8FE] border border-[#DCE3F2] rounded-lg p-1.5">
                      <span className="text-[0.66rem] font-semibold text-[#526082] shrink-0">Desc. R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={editingDiscountText}
                        onChange={(e) => setEditingDiscountText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            applyCartItemDiscount(item.productId, editingDiscountText);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingDiscountId(null);
                            setEditingDiscountText('');
                          }
                        }}
                        placeholder="0,00"
                        className="flex-1 min-w-0 rounded border border-[#CED8EC] bg-white px-2 py-0.5 text-[0.72rem] ld-tabular focus:border-[#163BB8] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => applyCartItemDiscount(item.productId, editingDiscountText)}
                        className="rounded bg-[#163BB8] text-white px-2 py-0.5 text-[0.66rem] font-bold hover:bg-[#123199] cursor-pointer"
                      >
                        OK
                      </button>
                      {item.descontoCents > 0 && (
                        <button
                          type="button"
                          onClick={() => applyCartItemDiscount(item.productId, '0')}
                          className="rounded border border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C] px-1.5 py-0.5 text-[0.66rem] font-bold hover:bg-[#FECACA] cursor-pointer"
                        >
                          Zerar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {cart.length === 0 && (
              <div className="py-10 text-center text-[0.76rem] text-[#7C88A8]">
                Clique em um produto à esquerda para iniciar.
              </div>
            )}
          </div>

          <div className="shrink-0 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <UiInput label="Cliente" value={clienteNome} onChange={(e) => setClienteNome(e.target.value)} />
              <UiInput
                label={`Desconto (R$) · máx. ${maxDiscountPercent}%`}
                value={descontoReais}
                onChange={(e) => setDescontoReais(e.target.value)}
              />
            </div>
            {!cartDiscountCheck.ok && (
              <p className="text-[0.68rem] font-semibold text-[#B91C1C]">
                {cartDiscountCheck.error}
              </p>
            )}
            <div className="rounded-xl p-3 bg-[#0E1A3B] text-white flex items-center justify-between gap-2">
              <span className="text-[0.76rem] opacity-80">TOTAL A PAGAR</span>
              <span className="text-[1.25rem] xl:text-[1.45rem] font-extrabold text-[#F3DC9F] ld-tabular">
                {formatBRL(totalCents)}
              </span>
            </div>
            <UiButton
              variant="gold"
              className="w-full"
              disabled={!cart.length}
              onClick={openPaymentModal}
            >
              Finalizar venda (F4)
            </UiButton>
          </div>
        </UiCard>
      </div>

      {/* Barra de atalhos */}
      <div className="hidden md:flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[0.69rem] text-[#526082] bg-white rounded-xl border border-[#DCE3F2] py-1.5 px-3">
        <span><strong>F2</strong> Buscar</span>
        <span><strong>F3</strong> Suspender/Retomar</span>
        <span><strong>F4</strong> Finalizar</span>
        <span><strong>F6</strong> Receber locação</span>
        <span><strong>F8</strong> Limpar</span>
        <span><strong>Esc</strong> Fechar/Limpar</span>
        <span><strong>Enter</strong> Bipar / adicionar código exato</span>
      </div>

      {/* Modais separados */}
      <PdvCashModal
        mode={cashModal}
        actorName={actorName}
        currentUserId={currentUserId}
        requiresPin={requiresPin}
        canCloseRegister={canCloseRegister}
        cashBreakdown={cashBreakdown}
        verifyUserPin={verifyUserPin}
        openRegister={openRegister}
        addCashMovement={addCashMovement}
        closeRegister={closeRegister}
        onClose={() => setCashModal(null)}
        onNotify={onNotify}
      />

      <PdvPaymentModal
        open={payOpen}
        totalCents={totalCents}
        company={company}
        notaExterna={notaExterna}
        onChangeNotaExterna={setNotaExterna}
        onClose={() => setPayOpen(false)}
        onConfirm={handleFinalizeSale}
        onNotify={onNotify}
      />

      <PdvReceiptModal
        sale={receiptSale}
        company={company}
        customers={customers}
        printFormat={printFormat}
        printHeader={printHeader}
        printFooter={printFooter}
        onClose={() => setReceiptSale(null)}
        onNotify={onNotify}
      />

      <PdvHistoryModal
        open={historyOpen}
        sales={sales}
        onClose={() => setHistoryOpen(false)}
        onStartExchange={setExchangeTarget}
        onStartRefund={setRefundSaleTarget}
      />

      <PdvExchangeModal
        target={exchangeTarget}
        catalog={catalog}
        availableByProductId={availableByProductId}
        actorName={actorName}
        currentUserId={currentUserId}
        requiresPin={requiresPin}
        verifyUserPin={verifyUserPin}
        exchangeSaleItem={exchangeSaleItem}
        onClose={() => setExchangeTarget(null)}
        onNotify={onNotify}
      />

      <PdvRefundModal
        target={refundSaleTarget}
        actorName={actorName}
        currentUserId={currentUserId}
        requiresPin={requiresPin}
        verifyUserPin={verifyUserPin}
        refundSale={refundSale}
        onClose={() => setRefundSaleTarget(null)}
        onNotify={onNotify}
      />

      <PdvRentalBalanceModal
        open={rentalBalanceOpen}
        rentalsOpen={rentalsOpen}
        actorName={actorName}
        receiveRentalBalance={receiveRentalBalance}
        onClose={() => setRentalBalanceOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
};
