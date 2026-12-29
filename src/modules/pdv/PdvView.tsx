import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  Check,
  Copy,
  MessageCircle,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import {
  UiButton,
  UiCard,
  UiInput,
  UiModal,
  UiSelect,
  UiStatusTag,
} from '../../shared/ui';
import { PixQrCodeSvg } from '../../shared/ui/PixQrCodeSvg';
import {
  DEFAULT_COMPANY_DISPLAY_NAME,
  resolveCompanyDisplayName,
} from '../../config/brand.config';
import { formatBRL, parseBRLToCents } from '../../shared/utils/money';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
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
import { buildPixBrCodeResult } from '../../shared/utils/pix';
import { printCurrentViewWithTitle } from '../../shared/utils/printDocument';
import { getPdvAvailableStock, usePdvStore } from './pdvStore';
import { isPdvSoundEnabled, playPdvBeep, setPdvSoundEnabled } from './pdvSound';
import { filterPdvProducts, resolvePdvScan } from './pdvSearch';
import {
  buildPdvReceiptWhatsAppText,
  buildPdvReceiptWhatsAppUrl,
} from './pdvReceiptWhatsApp';
import type { PdvCartItem, PdvPaymentMethod, PdvSale } from './types';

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

  // Modais
  const [cashModal, setCashModal] = useState<'abrir' | 'fechar' | 'mov' | null>(null);
  const [cashAmountReais, setCashAmountReais] = useState('');
  const [cashPin, setCashPin] = useState('');
  const [movKind, setMovKind] = useState<'sangria' | 'suprimento'>('sangria');
  const [movReason, setMovReason] = useState('');

  const [refundSaleTarget, setRefundSaleTarget] = useState<PdvSale | null>(null);
  const [refundPin, setRefundPin] = useState('');

  const [exchangeTarget, setExchangeTarget] = useState<PdvSale | null>(null);
  const [exchangeOldProductId, setExchangeOldProductId] = useState('');
  const [exchangeNewProductId, setExchangeNewProductId] = useState('');
  const [exchangeQty, setExchangeQty] = useState(1);
  const [exchangeMethod, setExchangeMethod] = useState<PdvPaymentMethod>('pix');
  const [exchangeReason, setExchangeReason] = useState('');
  const [exchangePin, setExchangePin] = useState('');

  const [payOpen, setPayOpen] = useState(false);
  const [payMethod1, setPayMethod1] = useState<PdvPaymentMethod>('pix');
  const [payMethod2, setPayMethod2] = useState<PdvPaymentMethod>('credito');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [payPart1Reais, setPayPart1Reais] = useState('0');
  const [cashReceivedReais, setCashReceivedReais] = useState('');
  const [pixCopied, setPixCopied] = useState(false);

  const [receiptSale, setReceiptSale] = useState<PdvSale | null>(null);
  const [receiptPhone, setReceiptPhone] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rentalBalanceOpen, setRentalBalanceOpen] = useState(false);
  const [selectedRentalId, setSelectedRentalId] = useState(rentalsOpen[0]?.id ?? '');
  const [rentalPayMethod, setRentalPayMethod] = useState<'pix' | 'dinheiro' | 'debito' | 'credito'>('pix');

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
    setPayPart1Reais((totalCents / 100).toFixed(2));
    setCashReceivedReais('');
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
    onNotify(
      hadAdjustment
        ? 'Venda retomada com quantidades ajustadas ao estoque atual.'
        : 'Venda retomada!',
      hadAdjustment ? 'warning' : 'info'
    );
  };

  const openRentalBalanceModal = () => {
    if (!rentalsOpen.some((r) => r.id === selectedRentalId)) {
      setSelectedRentalId(rentalsOpen[0]?.id ?? '');
    }
    setRentalPayMethod('pix');
    setRentalBalanceOpen(true);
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
          setCart([]);
          onNotify('Venda suspensa com sucesso!', 'info');
        } else if (suspended.length > 0) {
          handleResumeFirstSuspended();
        }
      } else if (e.key === 'F4' && cart.length > 0) {
        e.preventDefault();
        openPaymentModal();
      } else if (e.key === 'F6') {
        e.preventDefault();
        openRentalBalanceModal();
      } else if (e.key === 'F8') {
        e.preventDefault();
        setCart([]);
      } else if (e.key === 'F9' && cart.length > 0) {
        e.preventDefault();
        suspendSale(`Venda ${clienteNome}`, cart, clienteNome, descontoCents);
        setCart([]);
        onNotify('Venda suspensa com sucesso!', 'info');
      } else if (e.key === 'Escape') {
        if (exchangeTarget) {
          setExchangePin('');
          setExchangeTarget(null);
        } else if (refundSaleTarget) {
          setRefundPin('');
          setRefundSaleTarget(null);
        } else if (cashModal) {
          setCashPin('');
          setCashModal(null);
        } else if (payOpen) {
          setPayOpen(false);
        } else if (receiptSale) {
          setReceiptSale(null);
        } else if (rentalBalanceOpen) {
          setRentalBalanceOpen(false);
        } else if (historyOpen) {
          setHistoryOpen(false);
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
    query,
  ]);

  const splitPart1Cents = splitEnabled
    ? Math.max(0, Math.min(totalCents, Math.round((Number(payPart1Reais.replace(',', '.')) || 0) * 100)))
    : totalCents;
  const splitPart2Cents = Math.max(0, totalCents - splitPart1Cents);
  const showPixQr =
    payMethod1 === 'pix' || (splitEnabled && payMethod2 === 'pix' && splitPart2Cents > 0);
  const pixAmountCents = !splitEnabled
    ? totalCents
    : payMethod1 === 'pix' && payMethod2 === 'pix'
    ? totalCents
    : payMethod1 === 'pix'
    ? splitPart1Cents
    : payMethod2 === 'pix'
    ? splitPart2Cents
    : totalCents;

  const pixResult = buildPixBrCodeResult({
    chavePix: company.chavePix,
    valorCents: pixAmountCents,
    ref: 'LDPDV',
    merchantName:
      company.nomeFantasia?.trim() ||
      company.razaoSocial?.trim() ||
      DEFAULT_COMPANY_DISPLAY_NAME,
    merchantCity: company.cidade,
    merchantAddressFallback: company.endereco,
  });

  useEffect(() => {
    setPixCopied(false);
  }, [payOpen, pixAmountCents, payMethod1, payMethod2, splitEnabled]);

  useEffect(() => {
    if (!receiptSale) {
      setReceiptPhone('');
      return;
    }
    const targetName = receiptSale.clienteNome.trim().toLowerCase();
    const matchedCustomer = customers.find(
      (c) => !c.anonimizado && c.nome.trim().toLowerCase() === targetName
    );
    setReceiptPhone(matchedCustomer?.telefone || '');
  }, [receiptSale, customers]);

  const handleSendReceiptWhatsApp = () => {
    if (!receiptSale) return;
    const text = buildPdvReceiptWhatsAppText(
      receiptSale,
      resolveCompanyDisplayName(company.nomeFantasia),
      printFooter
    );
    const url = buildPdvReceiptWhatsAppUrl(receiptPhone, text);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
    onNotify(
      receiptPhone.replace(/\D/g, '').length >= 10
        ? 'Abrindo WhatsApp com o comprovante para o cliente.'
        : 'Abrindo WhatsApp — escolha o contato para enviar o comprovante.',
      'info'
    );
  };

  const handleCopyPix = async () => {
    if (!pixResult.ok) return;
    try {
      await navigator.clipboard?.writeText(pixResult.payload);
      setPixCopied(true);
      onNotify('Código Pix copia e cola copiado!', 'success');
      window.setTimeout(() => setPixCopied(false), 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente. Selecione e copie o código.', 'warning');
    }
  };

  const cashDueCents = !splitEnabled
    ? payMethod1 === 'dinheiro'
      ? totalCents
      : 0
    : (payMethod1 === 'dinheiro' ? splitPart1Cents : 0) +
      (payMethod2 === 'dinheiro' && splitPart2Cents > 0 ? splitPart2Cents : 0);
  const hasCashPayment = cashDueCents > 0;
  const cashReceivedTrimmed = cashReceivedReais.trim();
  const parsedCashReceivedCents =
    cashReceivedTrimmed === '' ? cashDueCents : parseBRLToCents(cashReceivedTrimmed);
  const cashReceivedInvalid =
    hasCashPayment && cashReceivedTrimmed !== '' && parsedCashReceivedCents === null;
  const cashShortageCents =
    hasCashPayment && parsedCashReceivedCents !== null && parsedCashReceivedCents < cashDueCents
      ? cashDueCents - parsedCashReceivedCents
      : 0;
  const cashChangeCents =
    hasCashPayment && parsedCashReceivedCents !== null && parsedCashReceivedCents > cashDueCents
      ? parsedCashReceivedCents - cashDueCents
      : 0;
  const quickCashBills = [2000, 5000, 10000, 20000].filter((cents) => cents > cashDueCents);

  const handleFinalizeSale = () => {
    const stockErr = validateCartStock(cart);
    if (stockErr) {
      playPdvBeep('error');
      onNotify(stockErr, 'warning');
      setPayOpen(false);
      return;
    }

    if (cashReceivedInvalid) {
      playPdvBeep('error');
      onNotify('Informe um valor recebido em dinheiro válido.', 'warning');
      return;
    }
    if (cashShortageCents > 0) {
      playPdvBeep('error');
      onNotify(
        `Valor recebido em dinheiro insuficiente. Faltam ${formatBRL(cashShortageCents)}.`,
        'warning'
      );
      return;
    }

    const pagamentos =
      splitEnabled && splitPart2Cents > 0
        ? [
            {
              metodo: payMethod1,
              valorCents:
                payMethod1 === 'dinheiro' ? splitPart1Cents + cashChangeCents : splitPart1Cents,
              ...(payMethod1 === 'dinheiro' && cashChangeCents > 0
                ? { trocoCents: cashChangeCents }
                : {}),
            },
            {
              metodo: payMethod2,
              valorCents:
                payMethod1 !== 'dinheiro' && payMethod2 === 'dinheiro'
                  ? splitPart2Cents + cashChangeCents
                  : splitPart2Cents,
              ...(payMethod1 !== 'dinheiro' && payMethod2 === 'dinheiro' && cashChangeCents > 0
                ? { trocoCents: cashChangeCents }
                : {}),
            },
          ]
        : [
            {
              metodo: payMethod1,
              valorCents:
                payMethod1 === 'dinheiro' ? totalCents + cashChangeCents : totalCents,
              ...(payMethod1 === 'dinheiro' && cashChangeCents > 0
                ? { trocoCents: cashChangeCents }
                : {}),
            },
          ];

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
    setCart([]);
    setNotaExterna('');
    setDescontoReais('0');
    setCashReceivedReais('');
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
          <UiButton
            size="sm"
            variant="secondary"
            onClick={openRentalBalanceModal}
          >
            <Banknote className="w-3.5 h-3.5" />
            Receber locação (F6)
          </UiButton>
          <UiButton size="sm" variant="secondary" onClick={() => setHistoryOpen(true)}>
            <RotateCcw className="w-3.5 h-3.5" />
            Histórico ({sales.length})
          </UiButton>
          {register?.status === 'aberto' ? (
            <>
              <UiButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  setCashAmountReais('');
                  setCashPin('');
                  setMovReason('');
                  setCashModal('mov');
                }}
              >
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
                  setCashPin('');
                  setCashAmountReais('');
                  setCashModal('fechar');
                }}
              >
                Fechar caixa
              </UiButton>
            </>
          ) : (
            <UiButton
              size="sm"
              variant="gold"
              onClick={() => {
                setCashAmountReais('');
                setCashPin('');
                setCashModal('abrir');
              }}
            >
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
              <UiButton
                size="sm"
                variant="secondary"
                onClick={handleResumeFirstSuspended}
              >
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
            <h3 className="text-[0.9rem] font-bold text-[#0E1A3B]">Carrinho ({cart.reduce((s, i) => s + i.quantidade, 0)})</h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (!cart.length) return;
                  suspendSale(`Venda ${clienteNome}`, cart, clienteNome, descontoCents);
                  setCart([]);
                  onNotify('Venda suspensa!', 'info');
                }}
                className="p-1.5 rounded-lg text-[#526082] hover:bg-[#F1F5FC] cursor-pointer"
                title="Suspender (F9)"
              >
                <PauseCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCart([])}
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
              <div className="py-10 text-center text-[0.76rem] text-[#7C88A8]">Clique em um produto à esquerda para iniciar.</div>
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
              <span className="text-[1.25rem] xl:text-[1.45rem] font-extrabold text-[#F3DC9F] ld-tabular">{formatBRL(totalCents)}</span>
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

      {/* Modal Abrir/Fechar/Movimentar Caixa */}
      <UiModal
        open={Boolean(cashModal)}
        title={cashModal === 'abrir' ? 'Abrir caixa' : cashModal === 'fechar' ? 'Fechar caixa' : 'Sangria / Suprimento'}
        onClose={() => {
          setCashPin('');
          setCashModal(null);
        }}
      >
        <div className="space-y-3">
          {cashModal === 'mov' && (
            <>
              <UiSelect
                label="Tipo"
                value={movKind}
                onChange={(e) => setMovKind(e.target.value as 'sangria' | 'suprimento')}
                options={[
                  { value: 'sangria', label: 'Sangria (retirada)' },
                  { value: 'suprimento', label: 'Suprimento (entrada)' },
                ]}
              />
              <UiInput label="Motivo" value={movReason} onChange={(e) => setMovReason(e.target.value)} />
            </>
          )}
          {cashModal === 'fechar' && (
            <div className="space-y-2">
              <div className="text-[0.76rem] text-[#2E3D66] bg-[#F5F8FE] p-3 rounded-xl border border-[#DCE3F2] space-y-1">
                <div className="flex items-center justify-between">
                  <span>Abertura do caixa</span>
                  <strong>{formatBRL(cashBreakdown.valorInicialCents)}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Vendas em dinheiro (turno atual)</span>
                  <strong className="text-[#15803D]">+ {formatBRL(cashBreakdown.vendasDinheiroCents)}</strong>
                </div>
                {cashBreakdown.recebimentosLocacaoCents > 0 && (
                  <div className="flex items-center justify-between">
                    <span>Recebimentos de locação (dinheiro)</span>
                    <strong className="text-[#15803D]">+ {formatBRL(cashBreakdown.recebimentosLocacaoCents)}</strong>
                  </div>
                )}
                {cashBreakdown.suprimentosManuaisCents > 0 && (
                  <div className="flex items-center justify-between">
                    <span>Suprimentos</span>
                    <strong className="text-[#15803D]">+ {formatBRL(cashBreakdown.suprimentosManuaisCents)}</strong>
                  </div>
                )}
                {cashBreakdown.sangriasManuaisCents > 0 && (
                  <div className="flex items-center justify-between">
                    <span>Sangrias</span>
                    <strong className="text-[#B91C1C]">- {formatBRL(cashBreakdown.sangriasManuaisCents)}</strong>
                  </div>
                )}
                {cashBreakdown.estornosTurnoAnteriorCents > 0 && (
                  <div className="flex items-center justify-between">
                    <span>Estornos de turnos anteriores</span>
                    <strong className="text-[#B91C1C]">- {formatBRL(cashBreakdown.estornosTurnoAnteriorCents)}</strong>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-[#CED8EC] text-[0.82rem] text-[#0E1A3B]">
                  <strong>Dinheiro esperado em caixa</strong>
                  <strong>{formatBRL(cashBreakdown.esperadoCents)}</strong>
                </div>
              </div>

              {cashBreakdown.vendasLegadoSemVinculoCount > 0 && (
                <p className="text-[0.68rem] text-[#92400E] bg-[#FEF3C7] border border-[#FDE68A] rounded-lg px-2.5 py-1.5">
                  {cashBreakdown.vendasLegadoSemVinculoCount} venda(s) antiga(s) sem vínculo de turno não entram neste fechamento para evitar somar caixas anteriores.
                </p>
              )}
            </div>
          )}
          <UiInput
            label={cashModal === 'fechar' ? 'Valor contado em dinheiro (R$)' : 'Valor (R$)'}
            placeholder={
              cashModal === 'fechar'
                ? 'Digite o valor contado na gaveta (ex.: 0,00)'
                : cashModal === 'abrir'
                ? 'Ex.: 0,00 ou 200,00'
                : 'Ex.: 50,00'
            }
            value={cashAmountReais}
            onChange={(e) => setCashAmountReais(e.target.value)}
          />
          {requiresPin && (
            <UiInput
              label="PIN do operador (4 dígitos)"
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="Digite seu PIN"
              value={cashPin}
              onChange={(e) => setCashPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          )}
          <div className="flex justify-end gap-2">
            <UiButton
              variant="secondary"
              onClick={() => {
                setCashPin('');
                setCashModal(null);
              }}
            >
              Cancelar
            </UiButton>
            <UiButton
              variant="gold"
              onClick={() => {
                if (requiresPin) {
                  if (!currentUserId || !verifyUserPin(currentUserId, cashPin)) {
                    logPermissionDenial(
                      `Operação de caixa (${cashModal ?? 'caixa'})`,
                      `PIN inválido ou ausente por ${actorName}`
                    );
                    onNotify('PIN do operador inválido. Informe seu PIN de 4 dígitos.', 'warning');
                    return;
                  }
                }
                const parsed = parseBRLToCents(cashAmountReais);
                if (cashModal === 'abrir') {
                  const cents = cashAmountReais.trim() === '' ? 0 : parsed;
                  if (cents === null || cents < 0) {
                    onNotify('Informe um valor inicial válido (0,00 ou maior).', 'warning');
                    return;
                  }
                  openRegister(cents, actorName);
                  onNotify(`Caixa aberto com ${formatBRL(cents)}!`, 'success');
                } else if (cashModal === 'mov') {
                  if (parsed === null || parsed <= 0) {
                    onNotify('Informe um valor maior que zero para a movimentação.', 'warning');
                    return;
                  }
                  try {
                    addCashMovement(movKind, parsed, movReason, actorName);
                    onNotify(`${movKind === 'sangria' ? 'Sangria' : 'Suprimento'} registrada!`, 'info');
                  } catch (err) {
                    onNotify(
                      err instanceof Error
                        ? err.message
                        : 'Não foi possível registrar a movimentação de caixa.',
                      'warning'
                    );
                    return;
                  }
                } else {
                  if (!canCloseRegister) {
                    logPermissionDenial('Fechar caixa', `Tentativa no modal por ${actorName}`);
                    onNotify('Seu perfil não possui permissão para fechar o caixa.', 'warning');
                    return;
                  }
                  if (cashAmountReais.trim() === '' || parsed === null || parsed < 0) {
                    onNotify('Informe o valor contado em dinheiro antes de fechar o caixa.', 'warning');
                    return;
                  }
                  const res = closeRegister(parsed);
                  if (res) {
                    onNotify(
                      `Caixa fechado! Esperado: ${formatBRL(res.expectedCents)} · Diferença: ${formatBRL(res.diffCents)}.`,
                      res.diffCents === 0 ? 'success' : 'warning'
                    );
                  } else {
                    onNotify('Não foi possível fechar o caixa. Verifique sua permissão.', 'warning');
                    return;
                  }
                }
                setCashAmountReais('');
                setCashPin('');
                setCashModal(null);
              }}
            >
              Confirmar
            </UiButton>
          </div>
        </div>
      </UiModal>

      {/* Modal Pagamento PDV */}
      <UiModal open={payOpen} title={`Finalizar pagamento · ${formatBRL(totalCents)}`} onClose={() => setPayOpen(false)}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <UiSelect
              label="Forma principal"
              value={payMethod1}
              onChange={(e) => setPayMethod1(e.target.value as PdvPaymentMethod)}
              options={[
                { value: 'pix', label: 'Pix (BR Code)' },
                { value: 'dinheiro', label: 'Dinheiro' },
                { value: 'debito', label: 'Cartão Débito' },
                { value: 'credito', label: 'Cartão Crédito' },
                { value: 'transferencia', label: 'Transferência' },
                { value: 'vale_cliente', label: 'Crédito / Vale' },
                { value: 'crediario', label: 'Crediário / Fiado' },
              ]}
            />
            <UiInput label="Nº nota externa (opcional)" value={notaExterna} onChange={(e) => setNotaExterna(e.target.value)} placeholder="Opcional" />
          </div>

          <label className="inline-flex items-center gap-2 text-[0.76rem] font-semibold cursor-pointer">
            <input type="checkbox" checked={splitEnabled} onChange={(e) => setSplitEnabled(e.target.checked)} className="accent-[#163BB8]" />
            Pagamento dividido (2 formas)
          </label>

          {splitEnabled && (
            <div className="grid grid-cols-2 gap-2">
              <UiInput label="Valor na 1ª forma (R$)" value={payPart1Reais} onChange={(e) => setPayPart1Reais(e.target.value)} />
              <UiSelect
                label="2ª forma"
                value={payMethod2}
                onChange={(e) => setPayMethod2(e.target.value as PdvPaymentMethod)}
                options={[
                  { value: 'credito', label: 'Cartão Crédito' },
                  { value: 'debito', label: 'Cartão Débito' },
                  { value: 'dinheiro', label: 'Dinheiro' },
                  { value: 'pix', label: 'Pix' },
                ]}
              />
            </div>
          )}

          {hasCashPayment && (
            <div className="rounded-xl bg-[#F5F8FE] border border-[#DCE3F2] p-3 space-y-2.5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="flex-1 min-w-[10rem]">
                  <UiInput
                    label={`Valor recebido em dinheiro (a pagar: ${formatBRL(cashDueCents)})`}
                    placeholder={`Exato: ${(cashDueCents / 100).toFixed(2).replace('.', ',')}`}
                    inputMode="decimal"
                    value={cashReceivedReais}
                    onChange={(e) => setCashReceivedReais(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1 pb-0.5">
                  <button
                    type="button"
                    onClick={() => setCashReceivedReais('')}
                    className={`rounded-lg border px-2 py-1 text-[0.68rem] font-bold transition-colors cursor-pointer ${
                      cashReceivedTrimmed === ''
                        ? 'bg-[#163BB8] border-[#163BB8] text-white'
                        : 'bg-white border-[#CED8EC] text-[#2E3D66] hover:border-[#163BB8]'
                    }`}
                  >
                    Exato
                  </button>
                  {quickCashBills.map((cents) => {
                    const formatted = (cents / 100).toFixed(2).replace('.', ',');
                    const active = parsedCashReceivedCents === cents && cashReceivedTrimmed !== '';
                    return (
                      <button
                        key={cents}
                        type="button"
                        onClick={() => setCashReceivedReais(formatted)}
                        className={`rounded-lg border px-2 py-1 text-[0.68rem] font-bold ld-tabular transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#163BB8] border-[#163BB8] text-white'
                            : 'bg-white border-[#CED8EC] text-[#2E3D66] hover:border-[#163BB8]'
                        }`}
                      >
                        {formatBRL(cents).replace(',00', '')}
                      </button>
                    );
                  })}
                </div>
              </div>

              {cashReceivedInvalid ? (
                <p className="text-[0.72rem] font-bold text-[#B91C1C]">
                  Digite um valor válido (ex.: 50,00).
                </p>
              ) : cashShortageCents > 0 ? (
                <div className="rounded-lg bg-[#FEE2E2] border border-[#FECACA] px-2.5 py-1.5 flex items-center justify-between text-[0.76rem] text-[#991B1B]">
                  <span className="font-semibold">Valor insuficiente · faltam</span>
                  <strong className="text-[0.95rem] ld-tabular">{formatBRL(cashShortageCents)}</strong>
                </div>
              ) : (
                <div className="rounded-lg bg-[#0E1A3B] px-3 py-2 flex items-center justify-between text-white">
                  <span className="text-[0.74rem] font-semibold opacity-85">
                    {cashChangeCents > 0 ? 'Troco a devolver' : 'Valor exato (sem troco)'}
                  </span>
                  <strong className="text-[1.15rem] font-extrabold text-[#F3DC9F] ld-tabular">
                    {formatBRL(cashChangeCents)}
                  </strong>
                </div>
              )}
            </div>
          )}

          {showPixQr && (
            pixResult.ok ? (
              <div className="rounded-xl bg-[#E7F8EE] border border-[#BBF7D0] p-3 flex flex-col sm:flex-row items-center gap-3 text-[0.74rem] text-[#14532D]">
                <div className="p-1.5 rounded-lg bg-white border border-[#86EFAC] flex items-center justify-center shrink-0">
                  <PixQrCodeSvg value={pixResult.payload} size={108} />
                </div>
                <div className="min-w-0 flex-1 w-full">
                  <p className="font-bold text-[#0E1A3B]">
                    Pix Copia e Cola · <span className="text-[#15803D] ld-tabular">{formatBRL(pixAmountCents)}</span>
                  </p>
                  <p className="text-[0.68rem] text-[#166534] mt-0.5">
                    Recebedor: {pixResult.merchantName} · {pixResult.merchantCity}
                  </p>
                  <p className="text-[0.64rem] font-mono break-all text-[#166534]/90 bg-white/70 border border-[#BBF7D0] rounded-lg px-2 py-1 mt-1.5 max-h-14 overflow-auto">
                    {pixResult.payload}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyPix()}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white px-2.5 py-1 text-[0.72rem] font-bold transition-colors cursor-pointer"
                  >
                    {pixCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {pixCopied ? 'Código copiado!' : 'Copiar código Pix'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#FEF3C7] border border-[#FDE68A] p-2.5 text-[0.68rem] text-[#92400E]">
                <p className="font-bold">Chave Pix não cadastrada ou inválida</p>
                <p>{pixResult.error}</p>
              </div>
            )
          )}

          <div className="flex justify-end gap-2">
            <UiButton variant="secondary" onClick={() => setPayOpen(false)}>Cancelar</UiButton>
            <UiButton variant="gold" onClick={handleFinalizeSale}>Confirmar recebimento</UiButton>
          </div>
        </div>
      </UiModal>

      {/* Modal Cupom Não Fiscal (80mm ou A4 conforme Configurações) */}
      <UiModal
        open={Boolean(receiptSale)}
        title={`Cupom NÃO FISCAL (${printFormat === 'a4' ? 'A4' : '80mm'})`}
        onClose={() => setReceiptSale(null)}
        maxWidthClass={printFormat === 'a4' ? 'max-w-[34rem]' : 'max-w-[26rem]'}
        hideHeaderOnPrint
      >
        {receiptSale && (
          <div className="space-y-3">
            <div
              className={`font-mono text-[0.74rem] bg-[#F5F8FE] border border-dashed border-[#B9C7E6] rounded-xl p-4 space-y-1.5 text-[#0E1A3B] ${
                printFormat === '80mm' ? 'ld-print-thermal' : 'ld-print-keep'
              }`}
            >
              <div className="text-center space-y-0.5">
                {getSafeCompanyLogoUrl(company.logoDataUrl) && (
                  <img
                    src={getSafeCompanyLogoUrl(company.logoDataUrl)!}
                    alt={resolveCompanyDisplayName(company.nomeFantasia)}
                    className="h-10 max-w-[120px] object-contain mx-auto mb-1"
                  />
                )}
                <p className="font-bold text-[0.88rem]">{resolveCompanyDisplayName(company.nomeFantasia)}</p>
                {company.documento && (
                  <p className="text-[0.66rem] text-[#526082]">CNPJ/CPF: {company.documento}</p>
                )}
                {(company.endereco || company.telefone) && (
                  <p className="text-[0.64rem] text-[#526082]">
                    {[company.endereco, company.telefone].filter(Boolean).join(' · ')}
                  </p>
                )}
                {printHeader.trim() && (
                  <p className="text-[0.66rem] font-semibold pt-0.5 whitespace-pre-line">
                    {printHeader}
                  </p>
                )}
              </div>

              <div className="border-t border-dashed border-[#94A3B8] pt-1.5 text-[0.68rem] space-y-0.5">
                <p className="text-center font-bold">
                  {receiptSale.numero} · {receiptSale.dataHora}
                </p>
                <p>Cliente: <strong>{receiptSale.clienteNome}</strong></p>
                <p>Operador: {receiptSale.operador}</p>
              </div>

              <div className="border-t border-dashed border-[#94A3B8] pt-1.5 space-y-1">
                {receiptSale.itens.map((i) => {
                  const lineGross = i.valorUnitarioCents * i.quantidade;
                  const lineNet = Math.max(0, lineGross - Math.max(0, i.descontoCents));
                  return (
                    <div key={`${i.productId}-${i.codigo}`} className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 break-words">
                        {i.quantidade}x {i.nome}
                        {i.descontoCents > 0 && (
                          <span className="block text-[0.64rem] text-[#526082]">
                            desc. item: -{formatBRL(i.descontoCents)}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 ld-tabular font-semibold">
                        {formatBRL(lineNet)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-dashed border-[#94A3B8] pt-1.5 space-y-0.5 text-[0.72rem]">
                {(receiptSale.descontoGeralCents > 0 ||
                  receiptSale.itens.some((i) => i.descontoCents > 0)) && (
                  <>
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span className="ld-tabular">{formatBRL(receiptSale.subtotalCents)}</span>
                    </div>
                    {receiptSale.descontoGeralCents > 0 && (
                      <div className="flex justify-between">
                        <span>Desconto geral</span>
                        <span className="ld-tabular">-{formatBRL(receiptSale.descontoGeralCents)}</span>
                      </div>
                    )}
                  </>
                )}
                <div className="flex justify-between font-bold text-[0.84rem] pt-0.5">
                  <span>TOTAL</span>
                  <span className="ld-tabular">{formatBRL(receiptSale.totalCents)}</span>
                </div>
              </div>

              {receiptSale.pagamentos.length > 0 && (
                <div className="border-t border-dashed border-[#94A3B8] pt-1.5 space-y-0.5 text-[0.68rem]">
                  {receiptSale.pagamentos.map((pg, idx) => (
                    <div key={`${pg.metodo}-${idx}`} className="flex justify-between">
                      <span className="uppercase">
                        {pg.metodo.replace('_', ' ')}
                        {pg.parcelas && pg.parcelas > 1 ? ` (${pg.parcelas}x)` : ''}
                      </span>
                      <span className="ld-tabular">
                        {formatBRL(pg.valorCents)}
                        {pg.trocoCents && pg.trocoCents > 0 ? ` · Troco ${formatBRL(pg.trocoCents)}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-dashed border-[#94A3B8] pt-1.5 text-center space-y-0.5">
                <p className="text-[0.64rem] font-semibold">
                  SEM VALOR FISCAL — DOCUMENTO DE CONFERÊNCIA
                </p>
                {printFooter.trim() && (
                  <p className="text-[0.64rem] text-[#526082] whitespace-pre-line">
                    {printFooter}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-2.5 ld-no-print">
              <UiInput
                label="WhatsApp do cliente (opcional — vazio abre seletor)"
                placeholder="(11) 99999-9999"
                inputMode="tel"
                value={receiptPhone}
                onChange={(e) => setReceiptPhone(e.target.value)}
              />
              <div className="flex flex-wrap justify-end gap-2">
                <UiButton
                  variant="secondary"
                  onClick={handleSendReceiptWhatsApp}
                  className="border-[#86EFAC] bg-[#E7F8EE] text-[#15803D] hover:bg-[#DCFCE7]"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Enviar por WhatsApp
                </UiButton>
                <UiButton
                  variant="secondary"
                  onClick={() =>
                    printCurrentViewWithTitle(
                      `Cupom_${receiptSale.numero}_${receiptSale.clienteNome}`,
                      printFormat === 'a4' ? 'a4-portrait' : 'thermal-80mm'
                    )
                  }
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir ({printFormat === 'a4' ? 'A4' : '80mm'})
                </UiButton>
                <UiButton variant="gold" onClick={() => setReceiptSale(null)}>Concluir</UiButton>
              </div>
            </div>
          </div>
        )}
      </UiModal>

      {/* Modal Histórico e Estorno */}
      <UiModal open={historyOpen} title="Histórico de vendas, trocas e estornos" onClose={() => setHistoryOpen(false)}>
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
                    onClick={() => {
                      const firstLine = s.itens[0];
                      const firstReplacement = catalog.find(
                        (p) => p.id !== firstLine?.productId && (p.tipo === 'servico' || (availableByProductId.get(p.id) ?? 0) > 0)
                      );
                      setExchangeOldProductId(firstLine?.productId ?? '');
                      setExchangeNewProductId(firstReplacement?.id ?? '');
                      setExchangeQty(1);
                      setExchangeMethod('pix');
                      setExchangeReason('');
                      setExchangePin('');
                      setExchangeTarget(s);
                    }}
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Trocar item
                  </UiButton>
                  <UiButton
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setRefundPin('');
                      setRefundSaleTarget(s);
                    }}
                  >
                    Estornar
                  </UiButton>
                </div>
              )}
            </div>
          ))}
          {sales.length === 0 && <p className="py-6 text-center text-[#7C88A8] text-[0.78rem]">Nenhuma venda registrada neste turno.</p>}
        </div>
      </UiModal>

      {/* Modal Troca Dedicada de Item */}
      <UiModal
        open={Boolean(exchangeTarget)}
        title={exchangeTarget ? `Trocar item · ${exchangeTarget.numero}` : 'Trocar item'}
        subtitle={exchangeTarget ? `${exchangeTarget.clienteNome} · Ajuste automático de estoque e diferença em centavos` : ''}
        onClose={() => {
          setExchangePin('');
          setExchangeTarget(null);
        }}
      >
        {exchangeTarget && (() => {
          const oldLine = exchangeTarget.itens.find((i) => i.productId === exchangeOldProductId) ?? exchangeTarget.itens[0];
          const newCandidates = catalog.filter((p) => {
            if (!oldLine || p.id === oldLine.productId) return false;
            return p.tipo === 'servico' || (availableByProductId.get(p.id) ?? 0) > 0;
          });
          const newProd = newCandidates.find((p) => p.id === exchangeNewProductId) ?? newCandidates[0];
          const maxQty = oldLine?.quantidade ?? 1;
          const clampedQty = Math.max(1, Math.min(maxQty, Math.floor(exchangeQty || 1)));
          const newUnitPriceCents = newProd
            ? newProd.precoVendaCents > 0
              ? newProd.precoVendaCents
              : newProd.valorLocacaoCents
            : 0;
          const diffCents = oldLine && newProd ? (newUnitPriceCents - oldLine.valorUnitarioCents) * clampedQty : 0;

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
                  options={exchangeTarget.itens.map((i) => ({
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
                  onChange={(e) => setExchangeQty(Math.max(1, Math.min(maxQty, Number(e.target.value) || 1)))}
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
                    diffCents > 0 ? 'text-[#163BB8]' : diffCents < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {diffCents === 0 ? 'R$ 0,00' : `${diffCents > 0 ? '+' : '-'} ${formatBRL(Math.abs(diffCents))}`}
                </strong>
              </div>

              {diffCents !== 0 && (
                <UiSelect
                  label={diffCents > 0 ? 'Forma de recebimento da diferença' : 'Forma de devolução da diferença'}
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
                <UiButton
                  variant="secondary"
                  onClick={() => {
                    setExchangePin('');
                    setExchangeTarget(null);
                  }}
                >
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
                          `Venda ${exchangeTarget.numero} · PIN inválido por ${actorName}`
                        );
                        onNotify('PIN inválido. Confirme com seu PIN de 4 dígitos.', 'warning');
                        return;
                      }
                    }
                    const res = exchangeSaleItem({
                      saleId: exchangeTarget.id,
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
                      `Troca concluída na ${exchangeTarget.numero}! Estoque atualizado automaticamente.`,
                      'success'
                    );
                    setExchangePin('');
                    setExchangeTarget(null);
                  }}
                >
                  Confirmar troca
                </UiButton>
              </div>
            </div>
          );
        })()}
      </UiModal>

      {/* Modal Confirmação de Estorno com PIN */}
      <UiModal
        open={Boolean(refundSaleTarget)}
        title={refundSaleTarget ? `Confirmar estorno · ${refundSaleTarget.numero}` : 'Confirmar estorno'}
        subtitle={refundSaleTarget ? `${refundSaleTarget.clienteNome} · ${formatBRL(refundSaleTarget.totalCents)}` : ''}
        onClose={() => {
          setRefundPin('');
          setRefundSaleTarget(null);
        }}
      >
        {refundSaleTarget && (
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
              <UiButton
                variant="secondary"
                onClick={() => {
                  setRefundPin('');
                  setRefundSaleTarget(null);
                }}
              >
                Cancelar
              </UiButton>
              <UiButton
                variant="gold"
                onClick={() => {
                  if (requiresPin) {
                    if (!currentUserId || !verifyUserPin(currentUserId, refundPin)) {
                      logPermissionDenial(
                        'Estorno de venda PDV',
                        `Venda ${refundSaleTarget.numero} · PIN inválido por ${actorName}`
                      );
                      onNotify('PIN inválido. Confirme com seu PIN de 4 dígitos.', 'warning');
                      return;
                    }
                  }
                  const refundRes = refundSale(refundSaleTarget.id, 'Estorno no balcão', actorName);
                  if (!refundRes.ok) {
                    onNotify(
                      refundRes.error || 'Não foi possível estornar a venda.',
                      'warning'
                    );
                    return;
                  }
                  onNotify(`Venda ${refundSaleTarget.numero} estornada e estoque devolvido!`, 'warning');
                  setRefundPin('');
                  setRefundSaleTarget(null);
                }}
              >
                Confirmar estorno
              </UiButton>
            </div>
          </div>
        )}
      </UiModal>

      {/* Modal Receber Saldo de Locação no PDV */}
      <UiModal open={rentalBalanceOpen} title="Receber saldo de locação no PDV" onClose={() => setRentalBalanceOpen(false)}>
        <div className="space-y-3">
          {rentalsOpen.length > 0 ? (
            <>
              <UiSelect
                label="Locação com saldo em aberto"
                value={selectedRentalId}
                onChange={(e) => setSelectedRentalId(e.target.value)}
                options={rentalsOpen.map((r) => ({ value: r.id, label: `${r.numero} · ${r.clienteNome} (Saldo ${formatBRL(r.saldoCents)})` }))}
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
                    setRentalBalanceOpen(false);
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
            <p className="text-[0.8rem] text-[#526082]">Nenhuma locação com saldo pendente no momento.</p>
          )}
        </div>
      </UiModal>
    </div>
  );
};
