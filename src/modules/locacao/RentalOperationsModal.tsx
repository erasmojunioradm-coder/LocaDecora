import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  Image as ImageIcon,
  PackageCheck,
  Printer,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { UiButton, UiInput, UiModal, requestConfirmDelete } from '../../shared/ui';
import { formatBRL } from '../../shared/utils/money';
import {
  exportCurrentViewAsPdf,
  formatPdfExportFeedback,
  printCurrentViewWithTitle,
} from '../../shared/utils/printDocument';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import { useAccessStore } from '../acesso/accessStore';
import { useCatalogStore } from '../catalogo/catalogStore';
import { useKitsGalleryStore } from '../kits_galeria/kitsGalleryStore';
import { useSensitivePermission } from '../acesso/permissions';
import { isPdvSoundEnabled, playPdvBeep, setPdvSoundEnabled } from '../pdv/pdvSound';
import { resolveRentalLineScan } from './rentalScan';
import {
  evaluateCheckoutEligibility,
  getReturnConferenceLines,
  getReturnLineLimit,
  validateReturnConference,
} from './rentalsStore';
import type { RentalContract, ReturnDamagePhoto } from './types';

function readImageAsCompactDataUrl(file: File, callback: (dataUrl: string) => void): void {
  const reader = new FileReader();
  reader.onload = () => {
    const rawUrl = typeof reader.result === 'string' ? reader.result : '';
    if (!rawUrl.startsWith('data:image/')) return;
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      callback(rawUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 720;
        const scale = Math.min(1, maxSide / Math.max(img.width || maxSide, img.height || maxSide));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          callback(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        callback(canvas.toDataURL('image/jpeg', 0.82));
      } catch {
        callback(rawUrl);
      }
    };
    img.onerror = () => callback(rawUrl);
    img.src = rawUrl;
  };
  reader.readAsDataURL(file);
}

export const RentalOperationsModal: React.FC<{
  mode: 'saida' | 'devolucao' | null;
  rental: RentalContract | null;
  onClose: () => void;
  onCheckout: (
    recebedorNome: string,
    excecao: boolean,
    scannedUnits?: Array<{ productId: string; unitId: string; rentalRevenueUnitCents: number }>
  ) => boolean | void;
  onReturn: (
    conference: Array<{ lineId: string; okQty: number; brokenQty: number; lostQty: number }>,
    justificativa: string,
    options?: {
      waiveDamages?: boolean;
      damagePhotos?: ReturnDamagePhoto[];
      scannedUnits?: Array<{ productId: string; unitId: string; outcome: 'ok' | 'broken' }>;
    }
  ) => void;
}> = ({ mode, rental, onClose, onCheckout, onReturn }) => {
  const company = useAccessStore((s) => s.company);
  const printHeader = useAccessStore((s) => s.printHeader);
  const printFooter = useAccessStore((s) => s.printFooter);
  const kits = useKitsGalleryStore((s) => s.kits);
  const catalog = useCatalogStore((s) => s.items);
  const [recebedor, setRecebedor] = useState('');
  const [excecao, setExcecao] = useState(false);
  const [waiveDamages, setWaiveDamages] = useState(false);
  const [justificativa, setJustificativa] = useState('Item danificado/quebrado conferido na devolução');
  const [rows, setRows] = useState<
    Array<{ lineId: string; okQty: number; brokenQty: number; lostQty: number }>
  >([]);
  const [damagePhotos, setDamagePhotos] = useState<Record<string, string>>({});
  const [scanCode, setScanCode] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(isPdvSoundEnabled);
  const [checkoutScanned, setCheckoutScanned] = useState<Record<string, number>>({});
  const [checkoutScannedUnitLinks, setCheckoutScannedUnitLinks] = useState<
    Record<string, { productId: string; unitId: string; rentalRevenueUnitCents: number }>
  >({});
  const [returnScanned, setReturnScanned] = useState<Record<string, number>>({});
  const [returnScannedUnitLinks, setReturnScannedUnitLinks] = useState<
    Record<string, { productId: string; unitId: string; outcome: 'ok' | 'broken' }>
  >({});
  const [returnScanTarget, setReturnScanTarget] = useState<'ok' | 'broken'>('ok');
  const [returnStrictMode, setReturnStrictMode] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<{
    message: string;
    tone: 'info' | 'success' | 'warning';
  } | null>(null);

  const canReleaseWithoutSignal = useSensitivePermission('liberarRetiradaSemSinal');
  const canWaiveDamages = useSensitivePermission('perdoarAtrasoOuDano');

  const returnLines = useMemo(
    () => (mode === 'devolucao' && rental ? getReturnConferenceLines(rental, kits, catalog) : []),
    [mode, rental, kits, catalog]
  );

  useEffect(() => {
    if (!rental) return;
    setRecebedor(rental.autorizadosResumo || rental.clienteNome);
    setExcecao(false);
    setDamagePhotos({});
    setScanCode('');
    setScanFeedback(null);
    setCheckoutScanned({});
    setCheckoutScannedUnitLinks({});
    setReturnScanned({});
    setReturnScannedUnitLinks({});
    setReturnScanTarget('ok');
    setReturnStrictMode(false);
    setRows(
      (mode === 'devolucao' ? returnLines : rental.itens).map((i) => ({
        lineId: i.id,
        okQty: getReturnLineLimit(i),
        brokenQty: 0,
        lostQty: 0,
      }))
    );
  }, [rental, mode, returnLines]);

  const checkoutEligibility = useMemo(
    () => (mode === 'saida' && rental ? evaluateCheckoutEligibility(rental) : null),
    [mode, rental]
  );

  const needsException = Boolean(mode === 'saida' && checkoutEligibility?.requiresException);

  useEffect(() => {
    if (!canReleaseWithoutSignal || !needsException) {
      setExcecao(false);
    }
  }, [canReleaseWithoutSignal, needsException]);

  if (!mode || !rental) return null;

  const returnValidation =
    mode === 'devolucao'
      ? validateReturnConference(rental, rows, { kits, catalog })
      : { ok: true, itemErrors: {} as Record<string, string> };

  const estimatedDamageCents = returnLines.reduce((sum, line) => {
    const r = rows.find((x) => x.lineId === line.id);
    if (!r || line.tipo !== 'produto') return sum;
    const broken = Number.isFinite(r.brokenQty) && r.brokenQty > 0 ? Math.floor(r.brokenQty) : 0;
    const lost = Number.isFinite(r.lostQty) && r.lostQty > 0 ? Math.floor(r.lostQty) : 0;
    return sum + (broken + lost) * line.valorReposicaoCents;
  }, 0);

  const effectiveException = needsException && canReleaseWithoutSignal && excecao;

  const checkoutTotalUnits = rental.itens.reduce((s, i) => s + i.quantidade, 0);
  const checkoutScannedUnits = rental.itens.reduce(
    (s, i) => s + Math.min(i.quantidade, checkoutScanned[i.id] ?? 0),
    0
  );

  const returnTotalUnits = returnLines.reduce((s, i) => s + getReturnLineLimit(i), 0);
  const returnScannedUnits = returnLines.reduce(
    (s, i) => s + Math.min(getReturnLineLimit(i), returnScanned[i.id] ?? 0),
    0
  );

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setPdvSoundEnabled(next);
    if (next) playPdvBeep('item', true);
  };

  const handleCheckoutScan = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = scanCode.trim();
    if (!trimmed) return;
    const res = resolveRentalLineScan(trimmed, rental.itens, catalog, kits);
    if (res.status === 'not_found') {
      playPdvBeep('error');
      setScanFeedback({ tone: 'warning', text: `Código "${trimmed}" não encontrado no catálogo.` });
      return;
    }
    if (res.status === 'not_in_rental') {
      playPdvBeep('error');
      setScanFeedback({
        tone: 'warning',
        text: `Item "${res.foreignProductName ?? trimmed}" não pertence a esta locação.`,
      });
      return;
    }

    if (res.matchedBy === 'unidade' && res.matchedUnit && checkoutScannedUnitLinks[res.matchedUnit.id]) {
      playPdvBeep('error');
      setScanFeedback({
        tone: 'warning',
        text: `Etiqueta ${res.matchedUnit.numeroPatrimonio} já foi bipada na saída!`,
      });
      return;
    }

    const currentQty = checkoutScanned[res.line.id] ?? 0;
    if (currentQty >= res.line.quantidade) {
      playPdvBeep('error');
      setScanFeedback({
        tone: 'warning',
        text: `Todas as ${res.line.quantidade} un. de "${res.line.nome}" já foram bipadas na saída.`,
      });
      return;
    }

    if (res.matchedBy === 'unidade' && res.matchedProductId && res.matchedUnit) {
      const unitId = res.matchedUnit.id;
      const productId = res.matchedProductId;
      setCheckoutScannedUnitLinks((prev) => ({
        ...prev,
        [unitId]: {
          productId,
          unitId,
          rentalRevenueUnitCents: res.line.valorUnitarioCents,
        },
      }));
    }

    const nextQty = currentQty + 1;
    const nextMap = { ...checkoutScanned, [res.line.id]: nextQty };
    setCheckoutScanned(nextMap);
    const allComplete = rental.itens.every((it) => (nextMap[it.id] ?? 0) >= it.quantidade);
    playPdvBeep(allComplete ? 'success' : 'item');
    setScanFeedback({
      tone: 'success',
      text: res.matchedUnit
        ? `+1 conferido: ${res.matchedUnit.numeroPatrimonio} · ${res.line.nome} (${nextQty}/${res.line.quantidade}).`
        : `+1 conferido em ${res.line.nome} (${nextQty}/${res.line.quantidade}).`,
    });
    setScanCode('');
  };

  const handleReturnScan = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = scanCode.trim();
    if (!trimmed) return;
    const res = resolveRentalLineScan(trimmed, returnLines, catalog, kits);
    if (res.status === 'not_found') {
      playPdvBeep('error');
      setScanFeedback({ tone: 'warning', text: `Código "${trimmed}" não encontrado no catálogo.` });
      return;
    }
    if (res.status === 'not_in_rental') {
      playPdvBeep('error');
      setScanFeedback({
        tone: 'warning',
        text: `Item "${res.foreignProductName ?? trimmed}" não pertence a esta devolução.`,
      });
      return;
    }

    if (res.matchedBy === 'unidade' && res.matchedUnit && returnScannedUnitLinks[res.matchedUnit.id]) {
      playPdvBeep('error');
      setScanFeedback({
        tone: 'warning',
        text: `Etiqueta ${res.matchedUnit.numeroPatrimonio} já foi bipada na devolução!`,
      });
      return;
    }

    const recordScannedReturnUnit = (outcome: 'ok' | 'broken') => {
      if (res.matchedBy === 'unidade' && res.matchedProductId && res.matchedUnit) {
        const unitId = res.matchedUnit.id;
        const productId = res.matchedProductId;
        setReturnScannedUnitLinks((prev) => ({
          ...prev,
          [unitId]: { productId, unitId, outcome },
        }));
      }
    };

    const line = res.line;
    const maxQty = getReturnLineLimit(line);
    const row = rows.find((x) => x.lineId === line.id) ?? {
      lineId: line.id,
      okQty: maxQty,
      brokenQty: 0,
      lostQty: 0,
    };

    if (returnScanTarget === 'broken') {
      if (row.brokenQty + row.lostQty >= maxQty) {
        playPdvBeep('error');
        setScanFeedback({
          tone: 'warning',
          text: `Todas as ${maxQty} un. de "${line.nome}" já estão como quebradas ou perdidas.`,
        });
        return;
      }
      const nextBroken = row.brokenQty + 1;
      const nextOk = Math.min(row.okQty, Math.max(0, maxQty - nextBroken - row.lostQty));
      setRows((prev) =>
        prev.map((x) => (x.lineId === line.id ? { ...x, brokenQty: nextBroken, okQty: nextOk } : x))
      );
      setReturnScanned((prev) => ({
        ...prev,
        [line.id]: Math.min(maxQty, (prev[line.id] ?? 0) + 1),
      }));
      recordScannedReturnUnit('broken');
      playPdvBeep('item');
      setScanFeedback({
        tone: 'warning',
        text: res.matchedUnit
          ? `+1 QUEBRADO (${res.matchedUnit.numeroPatrimonio}) em ${line.nome} (quebrados: ${nextBroken}/${maxQty}).`
          : `+1 marcado como QUEBRADO em ${line.nome} (quebrados: ${nextBroken}/${maxQty}).`,
      });
      setScanCode('');
      return;
    }

    const currentScanned = returnScanned[line.id] ?? 0;
    const availableForOk = Math.max(0, maxQty - row.brokenQty - row.lostQty);

    if (returnStrictMode) {
      if (row.okQty >= availableForOk) {
        playPdvBeep('error');
        setScanFeedback({
          tone: 'warning',
          text: `Limite OK atingido em "${line.nome}" (${row.okQty}/${maxQty}).`,
        });
        return;
      }
      const nextOk = row.okQty + 1;
      const nextRows = rows.map((x) => (x.lineId === line.id ? { ...x, okQty: nextOk } : x));
      setRows(nextRows);
      setReturnScanned((prev) => ({ ...prev, [line.id]: Math.min(maxQty, currentScanned + 1) }));
      recordScannedReturnUnit('ok');
      const allAccounted = returnLines.every((l) => {
        const r = nextRows.find((x) => x.lineId === l.id);
        return r ? r.okQty + r.brokenQty + r.lostQty === getReturnLineLimit(l) : false;
      });
      playPdvBeep(allAccounted ? 'success' : 'item');
      setScanFeedback({
        tone: 'success',
        text: res.matchedUnit
          ? `+1 OK devolvido (${res.matchedUnit.numeroPatrimonio}) em ${line.nome} (${nextOk}/${maxQty}).`
          : `+1 OK devolvido em ${line.nome} (${nextOk}/${maxQty}).`,
      });
      setScanCode('');
      return;
    }

    if (currentScanned >= availableForOk) {
      playPdvBeep('error');
      setScanFeedback({
        tone: 'warning',
        text: `Todas as ${availableForOk} un. OK de "${line.nome}" já foram conferidas no bip.`,
      });
      return;
    }

    const nextScanned = currentScanned + 1;
    const nextMap = { ...returnScanned, [line.id]: nextScanned };
    setReturnScanned(nextMap);
    recordScannedReturnUnit('ok');
    const allScanned = returnLines.every((l) => (nextMap[l.id] ?? 0) >= getReturnLineLimit(l));
    playPdvBeep(allScanned ? 'success' : 'item');
    setScanFeedback({
      tone: 'success',
      text: res.matchedUnit
        ? `+1 conferido (${res.matchedUnit.numeroPatrimonio}) em ${line.nome} (${nextScanned}/${maxQty}).`
        : `+1 conferido no bip em ${line.nome} (${nextScanned}/${maxQty}).`,
    });
    setScanCode('');
  };

  return (
    <UiModal
      open={Boolean(mode && rental)}
      onClose={onClose}
      title={
        mode === 'saida'
          ? `Conferência de saída · ${rental.numero}`
          : `Conferência de devolução · ${rental.numero}`
      }
      subtitle={
        mode === 'saida'
          ? 'Confira item a item antes de liberar as peças para o cliente ou entrega.'
          : 'Registre itens OK, quebrados (vão p/ manutenção) ou perdidos (cobram reposição).'
      }
      maxWidthClass="max-w-[50rem]"
      hideHeaderOnPrint
    >
      {mode === 'saida' ? (
        <div className="flex flex-col gap-3">
          {/* Cabeçalho exclusivo do Romaneio impresso */}
          <div className="ld-print-only border-b-2 border-[#163BB8] pb-3 mb-1">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {getSafeCompanyLogoUrl(company.logoDataUrl) && (
                  <img
                    src={getSafeCompanyLogoUrl(company.logoDataUrl)!}
                    alt={resolveCompanyDisplayName(company.nomeFantasia)}
                    className="h-11 max-w-[130px] object-contain shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="font-serif text-[1.2rem] font-bold text-[#0E1A3B] break-words">
                    {resolveCompanyDisplayName(company.nomeFantasia)}
                  </p>
                  {printHeader.trim() && (
                    <p className="text-[0.7rem] text-[#163BB8] font-semibold whitespace-pre-line break-words">
                      {printHeader}
                    </p>
                  )}
                  <p className="text-[0.72rem] text-[#526082] mt-0.5">
                    ROMANEIO DE SAÍDA E CONFERÊNCIA DE PEÇAS
                  </p>
                </div>
              </div>
              <div className="text-right text-[0.74rem] shrink-0 max-w-[16rem] ld-print-text-right">
                <p className="font-bold text-[#163BB8] font-mono">{rental.numero}</p>
                <p className="text-[#0E1A3B] font-semibold break-words">{rental.clienteNome}</p>
                <p className="text-[#526082] ld-tabular">
                  Evento: {rental.dataEvento} · Devolução: {rental.dataDevolucaoPrevista}
                </p>
              </div>
            </div>
            <p className="text-[0.74rem] text-[#0E1A3B] mt-2">
              <strong>Quem retira / recebe:</strong> {recebedor || rental.clienteNome}
              {rental.localEvento ? ` · Local: ${rental.localEvento}` : ''}
            </p>
          </div>

          {checkoutEligibility && (
            <div className="grid grid-cols-2 gap-2 text-[0.74rem] ld-no-print">
              <div
                className={`px-3 py-2 rounded-xl border ${
                  checkoutEligibility.contractSigned
                    ? 'bg-[#E7F8EE] border-[#BBF7D0] text-[#15803D]'
                    : 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                }`}
              >
                <span className="block text-[0.68rem] uppercase font-bold opacity-80">Contrato</span>
                <strong>
                  {checkoutEligibility.contractSigned ? 'Assinado ✓' : 'Pendente de assinatura'}
                </strong>
              </div>
              <div
                className={`px-3 py-2 rounded-xl border ${
                  checkoutEligibility.signalMet
                    ? 'bg-[#E7F8EE] border-[#BBF7D0] text-[#15803D]'
                    : 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                }`}
              >
                <span className="block text-[0.68rem] uppercase font-bold opacity-80">Sinal mínimo</span>
                <strong className="ld-tabular">
                  {checkoutEligibility.signalMet
                    ? `Atingido (${formatBRL(checkoutEligibility.paidCents)}) ✓`
                    : `Pago ${formatBRL(checkoutEligibility.paidCents)} de ${formatBRL(checkoutEligibility.signalRequiredCents)}`}
                </strong>
              </div>
            </div>
          )}

          {needsException && checkoutEligibility && (
            <div
              role="alert"
              className={`p-3 rounded-xl border text-[0.76rem] ld-no-print ${
                canReleaseWithoutSignal
                  ? 'bg-[#FEF3C7] border-[#FCD34D] text-[#92400E]'
                  : 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
              }`}
            >
              <strong>Atenção — travas de saída pendentes:</strong>{' '}
              {checkoutEligibility.reasons.join(' e ')}.
              {canReleaseWithoutSignal ? (
                <>
                  {' '}Para liberar mesmo assim, marque a autorização excepcional (registrada na auditoria).
                  <label className="mt-1.5 flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effectiveException}
                      onChange={(e) => setExcecao(e.target.checked)}
                      className="accent-[#D97706]"
                    />
                    Autorizo liberação excepcional registrada em auditoria
                  </label>
                </>
              ) : (
                <p className="mt-1 font-semibold text-[#B91C1C]">
                  Seu perfil de acesso não possui permissão para liberar saídas sem sinal completo e contrato assinado.
                </p>
              )}
            </div>
          )}

          <div className="ld-no-print">
            <UiInput
              label="Quem está retirando / recebendo?"
              value={recebedor}
              onChange={(e) => setRecebedor(e.target.value)}
            />
          </div>

          <div className="ld-no-print space-y-2 rounded-xl border border-[#DCE3F2] bg-[#F5F8FE] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[0.74rem] font-bold text-[#0E1A3B]">
                <Barcode className="w-4 h-4 text-[#163BB8]" />
                Leitor de saída ({checkoutScannedUnits}/{checkoutTotalUnits} bipado(s))
              </span>
              <div className="flex items-center gap-1.5">
                <UiButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const all: Record<string, number> = {};
                    for (const item of rental.itens) all[item.id] = item.quantidade;
                    setCheckoutScanned(all);
                    playPdvBeep('success');
                    setScanFeedback({ tone: 'success', text: 'Todos os itens marcados como conferidos na saída.' });
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Conferir tudo
                </UiButton>
                <UiButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  aria-pressed={soundEnabled}
                  aria-label={soundEnabled ? 'Desativar som de bip' : 'Ativar som de bip'}
                  onClick={toggleSound}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-[#7C88A8]" />
                  )}
                  <span className="hidden sm:inline">{soundEnabled ? 'Bip' : 'Mudo'}</span>
                </UiButton>
              </div>
            </div>
            <form onSubmit={handleCheckoutScan} className="flex items-center gap-2">
              <input
                type="text"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder="Bipar código, EAN, patrimônio ou QR Code e pressionar Enter..."
                className="flex-1 rounded-lg border border-[#CED8EC] bg-white px-3 py-1.5 text-[0.76rem] focus:border-[#163BB8] focus:outline-none"
              />
              <UiButton type="submit" size="sm">
                +1 bip
              </UiButton>
            </form>
            {scanFeedback && (
              <p
                className={`text-[0.72rem] font-semibold ${
                  scanFeedback.tone === 'success' ? 'text-[#15803D]' : 'text-[#B45309]'
                }`}
              >
                {scanFeedback.text}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3F2] divide-y divide-[#F1F5FC] max-h-48 overflow-y-auto ld-print-expand">
            {rental.itens.map((item) => {
              const scanned = Math.min(item.quantidade, checkoutScanned[item.id] ?? 0);
              const fullyScanned = scanned >= item.quantidade;
              return (
                <div key={item.id} className="px-3.5 py-2 flex items-center justify-between gap-2 text-[0.78rem] ld-print-keep">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#0E1A3B] ld-print-wrap">
                      {item.quantidade}× {item.nome}
                    </span>
                    <span className="ml-2 text-[0.7rem] font-mono text-[#526082] ld-no-print">
                      {item.codigo}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[0.72rem] font-semibold ld-tabular ld-no-print ${
                        fullyScanned ? 'text-[#15803D]' : 'text-[#526082]'
                      }`}
                    >
                      {scanned}/{item.quantidade} bip
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#15803D] font-semibold">
                      <PackageCheck className="w-3.5 h-3.5" /> Conferido OK
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bloco de assinaturas exclusivo do Romaneio impresso */}
          <div className="ld-print-only-grid grid-cols-2 gap-8 pt-8 text-center text-[0.72rem] text-[#526082] ld-print-keep">
            <div>
              <div className="border-t border-[#0E1A3B] pt-1 font-semibold text-[#0E1A3B]">
                Conferido / Expedido por
              </div>
              <span>Data: ____/____/______ · Hora: ____:____</span>
            </div>
            <div>
              <div className="border-t border-[#0E1A3B] pt-1 font-semibold text-[#0E1A3B]">
                {recebedor || rental.clienteNome}
              </div>
              <span>Assinatura de recebimento · Doc.: __________</span>
            </div>
          </div>
          {printFooter.trim() && (
            <p className="ld-print-only pt-2 border-t border-[#DCE3F2] text-center text-[0.68rem] text-[#526082] whitespace-pre-line">
              {printFooter}
            </p>
          )}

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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE3F2] ld-no-print">
            <div className="flex flex-wrap items-center gap-2">
              <UiButton
                size="sm"
                variant="outline"
                onClick={() =>
                  printCurrentViewWithTitle(
                    `Romaneio_${rental.numero}_${rental.clienteNome}`,
                    'a4-portrait'
                  )
                }
              >
                <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
                Imprimir romaneio
              </UiButton>
              <UiButton
                size="sm"
                variant="gold"
                disabled={exportingPdf}
                onClick={() => {
                  if (exportingPdf) return;
                  setExportingPdf(true);
                  setPdfFeedback(null);
                  void exportCurrentViewAsPdf(
                    `Romaneio_${rental.numero}_${rental.clienteNome}`,
                    'a4-portrait'
                  )
                    .then((result) => {
                      const feedback = formatPdfExportFeedback(result);
                      if (feedback) setPdfFeedback(feedback);
                    })
                    .finally(() => setExportingPdf(false));
                }}
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
              </UiButton>
            </div>
            <div className="flex gap-2">
              <UiButton variant="secondary" size="sm" onClick={onClose}>
                Cancelar
              </UiButton>
              <UiButton
                size="sm"
                disabled={needsException && (!canReleaseWithoutSignal || !effectiveException)}
                onClick={() => {
                  if (
                    onCheckout(
                      recebedor || rental.clienteNome,
                      effectiveException,
                      Object.values(checkoutScannedUnitLinks)
                    ) !== false
                  ) {
                    onClose();
                  }
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Liberar saída (Locado)
              </UiButton>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Cabeçalho exclusivo do Termo de Devolução impresso */}
          <div className="ld-print-only border-b-2 border-[#163BB8] pb-3 mb-1">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {getSafeCompanyLogoUrl(company.logoDataUrl) && (
                  <img
                    src={getSafeCompanyLogoUrl(company.logoDataUrl)!}
                    alt={resolveCompanyDisplayName(company.nomeFantasia)}
                    className="h-11 max-w-[130px] object-contain shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="font-serif text-[1.2rem] font-bold text-[#0E1A3B] break-words">
                    {resolveCompanyDisplayName(company.nomeFantasia)}
                  </p>
                  {printHeader.trim() && (
                    <p className="text-[0.7rem] text-[#163BB8] font-semibold whitespace-pre-line break-words">
                      {printHeader}
                    </p>
                  )}
                  <p className="text-[0.72rem] text-[#526082] mt-0.5">
                    TERMO DE DEVOLUÇÃO, VISTORIA E APURAÇÃO DE AVARIAS
                  </p>
                </div>
              </div>
              <div className="text-right text-[0.74rem] shrink-0 max-w-[16rem] ld-print-text-right">
                <p className="font-bold text-[#163BB8] font-mono">{rental.numero}</p>
                <p className="text-[#0E1A3B] font-semibold break-words">{rental.clienteNome}</p>
                <p className="text-[#526082] ld-tabular">
                  Evento: {rental.dataEvento} · Devolução prev.: {rental.dataDevolucaoPrevista}
                </p>
              </div>
            </div>
            {rental.localEvento && (
              <p className="text-[0.72rem] text-[#526082] mt-1.5">
                Local do evento: <strong className="text-[#0E1A3B]">{rental.localEvento}</strong>
              </p>
            )}
          </div>

          <div className="ld-no-print space-y-2 rounded-xl border border-[#DCE3F2] bg-[#F5F8FE] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[0.74rem] font-bold text-[#0E1A3B]">
                <Barcode className="w-4 h-4 text-[#163BB8]" />
                Leitor de devolução ({returnScannedUnits}/{returnTotalUnits} bipado(s))
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReturnScanTarget('ok')}
                  className={`px-2 py-1 rounded-lg border text-[0.7rem] font-semibold cursor-pointer ${
                    returnScanTarget === 'ok'
                      ? 'bg-[#E7F8EE] border-[#86EFAC] text-[#15803D]'
                      : 'bg-white border-[#CED8EC] text-[#526082]'
                  }`}
                >
                  Bip = OK (+1)
                </button>
                <button
                  type="button"
                  onClick={() => setReturnScanTarget('broken')}
                  className={`px-2 py-1 rounded-lg border text-[0.7rem] font-semibold cursor-pointer ${
                    returnScanTarget === 'broken'
                      ? 'bg-[#FEF3C7] border-[#FCD34D] text-[#B45309]'
                      : 'bg-white border-[#CED8EC] text-[#526082]'
                  }`}
                >
                  Bip = Quebrado (+1)
                </button>
                {!returnStrictMode ? (
                  <UiButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    title="Zera a coluna OK para contar cada peça devolvida pelo bip"
                    onClick={() => {
                      setRows(
                        returnLines.map((i) => ({
                          lineId: i.id,
                          okQty: 0,
                          brokenQty: 0,
                          lostQty: 0,
                        }))
                      );
                      setReturnScanned({});
                      setReturnScannedUnitLinks({});
                      setReturnStrictMode(true);
                      setScanFeedback({
                        tone: 'success',
                        text: 'Contagem zerada! Bipe as peças devolvidas uma a uma.',
                      });
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Zerar OK p/ bipar
                  </UiButton>
                ) : (
                  <>
                    <UiButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setRows((prev) =>
                          prev.map((r) => {
                            const line = returnLines.find((l) => l.id === r.lineId);
                            const maxQty = line ? getReturnLineLimit(line) : r.okQty;
                            const missing = Math.max(0, maxQty - r.okQty - r.brokenQty);
                            return { ...r, lostQty: missing };
                          })
                        );
                        setScanFeedback({
                          tone: 'warning',
                          text: 'Unidades não bipadas foram lançadas como perdidas.',
                        });
                      }}
                    >
                      Faltantes → Perdidos
                    </UiButton>
                    <UiButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setRows(
                          returnLines.map((i) => ({
                            lineId: i.id,
                            okQty: getReturnLineLimit(i),
                            brokenQty: 0,
                            lostQty: 0,
                          }))
                        );
                        setReturnScannedUnitLinks({});
                        setReturnStrictMode(false);
                        setScanFeedback({ tone: 'success', text: 'Todas as unidades restauradas como OK.' });
                      }}
                    >
                      Restaurar tudo OK
                    </UiButton>
                  </>
                )}
                <UiButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  aria-pressed={soundEnabled}
                  aria-label={soundEnabled ? 'Desativar som de bip' : 'Ativar som de bip'}
                  onClick={toggleSound}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-[#7C88A8]" />
                  )}
                  <span className="hidden sm:inline">{soundEnabled ? 'Bip' : 'Mudo'}</span>
                </UiButton>
              </div>
            </div>
            <form onSubmit={handleReturnScan} className="flex items-center gap-2">
              <input
                type="text"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder={
                  returnScanTarget === 'broken'
                    ? 'Bipar item QUEBRADO (código, EAN, patrimônio ou QR)...'
                    : 'Bipar item devolvido OK (código, EAN, patrimônio ou QR)...'
                }
                className="flex-1 rounded-lg border border-[#CED8EC] bg-white px-3 py-1.5 text-[0.76rem] focus:border-[#163BB8] focus:outline-none"
              />
              <UiButton type="submit" size="sm">
                +1 bip
              </UiButton>
            </form>
            {scanFeedback && (
              <p
                className={`text-[0.72rem] font-semibold ${
                  scanFeedback.tone === 'success' ? 'text-[#15803D]' : 'text-[#B45309]'
                }`}
              >
                {scanFeedback.text}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3F2] overflow-x-auto ld-print-expand">
            <table className="w-full text-left border-collapse text-[0.76rem]">
              <thead>
                <tr className="bg-[#F5F8FE] border-b border-[#DCE3F2] text-[0.68rem] uppercase text-[#526082]">
                  <th className="py-2 px-3">Item</th>
                  <th className="py-2 px-2 text-center">OK</th>
                  <th className="py-2 px-2 text-center">Quebrado</th>
                  <th className="py-2 px-2 text-center">Perdido</th>
                  <th className="py-2 px-3 text-right">Reposição</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5FC]">
                {returnLines.map((line) => {
                  const maxQty = getReturnLineLimit(line);
                  const scannedQty = Math.min(maxQty, returnScanned[line.id] ?? 0);
                  const rowError = returnValidation.itemErrors[line.id];
                  const r = rows.find((x) => x.lineId === line.id) ?? {
                    lineId: line.id,
                    okQty: maxQty,
                    brokenQty: 0,
                    lostQty: 0,
                  };
                  const updateRow = (patch: Partial<typeof r>) => {
                    setRows((prev) =>
                      prev.map((x) => (x.lineId === line.id ? { ...x, ...patch } : x))
                    );
                  };
                  const parseInput = (raw: string) => (raw === '' ? 0 : Number(raw));
                  return (
                    <tr key={line.id} className={rowError ? 'bg-[#FEF2F2]/60' : undefined}>
                      <td className="py-2 px-3 font-semibold text-[#0E1A3B]">
                        <div>
                          {line.nome}{' '}
                          <span className="text-[#7C88A8]">(retirado: {maxQty})</span>
                        </div>
                        <div className="flex items-center gap-2 text-[0.68rem] font-normal text-[#526082]">
                          <span className="font-mono">{line.codigo}</span>
                          {scannedQty > 0 && (
                            <span className="font-semibold text-[#15803D] ld-tabular ld-no-print">
                              · {scannedQty}/{maxQty} bip
                            </span>
                          )}
                        </div>
                        {rowError && (
                          <p className="text-[0.68rem] font-semibold text-[#B91C1C] mt-0.5 ld-no-print">
                            {rowError}
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <span className="ld-no-print">
                          <input
                            type="number"
                            min={0}
                            max={maxQty}
                            step={1}
                            value={r.okQty}
                            onChange={(e) => updateRow({ okQty: parseInput(e.target.value) })}
                            className={`w-16 text-center rounded border px-1 py-0.5 ${
                              rowError ? 'border-[#DC2626]' : 'border-[#CED8EC]'
                            }`}
                          />
                        </span>
                        <span className="ld-print-only font-bold ld-tabular">{r.okQty}</span>
                      </td>
                      <td className="py-2 px-2 text-center">
                        <span className="ld-no-print">
                          <input
                            type="number"
                            min={0}
                            max={maxQty}
                            step={1}
                            value={r.brokenQty}
                            onChange={(e) => {
                              const b = parseInput(e.target.value);
                              const validBroken = Number.isInteger(b) && b >= 0 && b <= maxQty;
                              updateRow({
                                brokenQty: b,
                                okQty: validBroken ? Math.max(0, maxQty - b - Math.max(0, r.lostQty)) : 0,
                              });
                            }}
                            className={`w-16 text-center rounded border px-1 py-0.5 ${
                              rowError
                                ? 'border-[#DC2626] bg-[#FEF2F2]'
                                : 'border-[#FCD34D] bg-[#FEF9EC]'
                            }`}
                          />
                        </span>
                        <span className="ld-print-only font-bold ld-tabular">{r.brokenQty}</span>
                      </td>
                      <td className="py-2 px-2 text-center">
                        <span className="ld-no-print">
                          <input
                            type="number"
                            min={0}
                            max={maxQty}
                            step={1}
                            value={r.lostQty}
                            onChange={(e) => {
                              const l = parseInput(e.target.value);
                              const validLost = Number.isInteger(l) && l >= 0 && l <= maxQty;
                              updateRow({
                                lostQty: l,
                                okQty: validLost ? Math.max(0, maxQty - Math.max(0, r.brokenQty) - l) : 0,
                              });
                            }}
                            className={`w-16 text-center rounded border px-1 py-0.5 ${
                              rowError
                                ? 'border-[#DC2626] bg-[#FEF2F2]'
                                : 'border-[#FCA5A5] bg-[#FEF2F2]'
                            }`}
                          />
                        </span>
                        <span className="ld-print-only font-bold ld-tabular">{r.lostQty}</span>
                      </td>
                      <td className="py-2 px-3 text-right ld-tabular text-[#526082]">
                        {formatBRL(line.valorReposicaoCents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!returnValidation.ok && returnValidation.error && (
            <div className="p-2.5 rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] text-[0.74rem] font-semibold text-[#991B1B]">
              {returnValidation.error}
            </div>
          )}

          {returnValidation.ok && estimatedDamageCents > 0 && (
            <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] flex flex-col gap-2 text-[0.76rem] text-[#991B1B] ld-print-keep">
              <strong>
                Cobrança de reposição apurada: {formatBRL(estimatedDamageCents)} (quebrados vão automaticamente para Manutenção).
                {waiveDamages ? ' · Perdão de avaria marcado' : ''}
              </strong>
              <label className={`ld-no-print flex items-center gap-2 text-[0.74rem] font-semibold ${
                !canWaiveDamages ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              }`}>
                <input
                  type="checkbox"
                  checked={waiveDamages}
                  disabled={!canWaiveDamages}
                  onChange={(e) => setWaiveDamages(e.target.checked)}
                  className="accent-[#B0185A]"
                />
                Perdoar cobrança de reposição / avarias do cliente
                {!canWaiveDamages && (
                  <span className="text-[0.68rem] text-[#B91C1C] font-normal">
                    (Sem permissão de perdoar atrasos ou danos)
                  </span>
                )}
              </label>
              <div className="ld-no-print">
                <UiInput
                  label="Justificativa"
                  value={justificativa}
                  onChange={(e) => setJustificativa(e.target.value)}
                />
              </div>
              {justificativa.trim() && (
                <p className="ld-print-only text-[0.72rem]">
                  <strong>Observação / Justificativa:</strong> {justificativa}
                </p>
              )}
            </div>
          )}

          {returnLines.some((line) => {
            const row = rows.find((x) => x.lineId === line.id);
            return line.tipo === 'produto' && row && (row.brokenQty > 0 || row.lostQty > 0);
          }) && (
            <div className="p-3 rounded-xl bg-[#F5F8FE] border border-[#DCE3F2] space-y-2.5 ld-print-expand">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[0.76rem] font-bold text-[#0E1A3B]">
                    Comparativo Visual · Catálogo × Avaria na Devolução
                  </p>
                  <p className="text-[0.68rem] text-[#526082] ld-no-print">
                    Anexe a foto do dano para registro permanente junto à foto original do catálogo.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 max-h-[16rem] overflow-y-auto pr-1 ld-print-expand">
                {returnLines.map((line) => {
                  const row = rows.find((x) => x.lineId === line.id);
                  if (!row || line.tipo !== 'produto' || (row.brokenQty <= 0 && row.lostQty <= 0)) {
                    return null;
                  }
                  const catalogItem = catalog.find((p) => p.id === line.productId);
                  const catalogPhotoUrl = catalogItem?.fotos?.[0]?.dataUrl;
                  const damageUrl = damagePhotos[line.id];
                  const inputId = `damage-photo-${line.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

                  return (
                    <div
                      key={line.id}
                      className="rounded-xl bg-white border border-[#DCE3F2] p-2.5 space-y-2 ld-print-keep"
                    >
                      <div className="flex items-center justify-between text-[0.74rem]">
                        <strong className="text-[#0E1A3B]">{line.nome}</strong>
                        <span className="text-[#B91C1C] font-semibold ld-tabular">
                          {row.brokenQty > 0 ? `${row.brokenQty} quebrada(s)` : ''}
                          {row.brokenQty > 0 && row.lostQty > 0 ? ' · ' : ''}
                          {row.lostQty > 0 ? `${row.lostQty} perdida(s)` : ''}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 ld-print-grid-2 gap-2.5">
                        <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFC] p-2 flex flex-col gap-1.5">
                          <span className="text-[0.66rem] font-bold uppercase text-[#526082]">
                            Referência do Catálogo
                          </span>
                          {catalogPhotoUrl ? (
                            <img
                              src={catalogPhotoUrl}
                              alt={line.nome}
                              className="w-full h-28 object-cover rounded-md border border-[#E2E8F0]"
                            />
                          ) : (
                            <div className="w-full h-28 rounded-md border border-dashed border-[#CBD5E1] flex flex-col items-center justify-center text-[#7C88A8] text-[0.68rem] text-center px-2">
                              <ImageIcon className="w-5 h-5 mb-1 opacity-70" />
                              <span>Sem foto cadastrada ({line.codigo})</span>
                            </div>
                          )}
                        </div>

                        <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFC] p-2 flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[0.66rem] font-bold uppercase text-[#526082]">
                              Evidência na Devolução
                            </span>
                            {damageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  requestConfirmDelete({
                                    title: 'Remover foto de evidência?',
                                    message: `Deseja realmente remover a foto de devolução de "${line.nome}"?`,
                                    onConfirm: () =>
                                      setDamagePhotos((prev) => {
                                        const next = { ...prev };
                                        delete next[line.id];
                                        return next;
                                      }),
                                  })
                                }
                                className="ld-no-print inline-flex items-center gap-0.5 text-[0.66rem] text-[#B91C1C] hover:underline cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                Remover
                              </button>
                            )}
                          </div>
                          {damageUrl ? (
                            <img
                              src={damageUrl}
                              alt={`Avaria em ${line.nome}`}
                              className="w-full h-28 object-cover rounded-md border border-[#FCA5A5]"
                            />
                          ) : (
                            <>
                              <label
                                htmlFor={inputId}
                                className="ld-no-print w-full h-28 rounded-md border border-dashed border-[#93C5FD] bg-white hover:bg-[#EFF6FF] flex flex-col items-center justify-center text-[#163BB8] text-[0.7rem] font-semibold text-center px-2 cursor-pointer transition-colors"
                              >
                                <Camera className="w-5 h-5 mb-1" />
                                <span>Anexar foto da avaria</span>
                                <input
                                  id={inputId}
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    readImageAsCompactDataUrl(file, (dataUrl) => {
                                      setDamagePhotos((prev) => ({
                                        ...prev,
                                        [line.id]: dataUrl,
                                      }));
                                    });
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              <div className="ld-print-only w-full py-6 rounded-md border border-dashed border-[#CBD5E1] text-center text-[#7C88A8] text-[0.68rem]">
                                Sem foto de avaria anexada
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bloco de assinaturas exclusivo do Termo de Devolução impresso */}
          <div className="ld-print-only-grid grid-cols-2 gap-8 pt-8 text-center text-[0.72rem] text-[#526082] ld-print-keep">
            <div>
              <div className="border-t border-[#0E1A3B] pt-1 font-semibold text-[#0E1A3B]">
                Conferido / Recebido no depósito por
              </div>
              <span>Data: ____/____/______ · Hora: ____:____</span>
            </div>
            <div>
              <div className="border-t border-[#0E1A3B] pt-1 font-semibold text-[#0E1A3B]">
                {rental.clienteNome} / Devolvente
              </div>
              <span>Assinatura de ciência · Doc.: __________</span>
            </div>
          </div>
          {printFooter.trim() && (
            <p className="ld-print-only pt-2 border-t border-[#DCE3F2] text-center text-[0.68rem] text-[#526082] whitespace-pre-line">
              {printFooter}
            </p>
          )}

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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE3F2] ld-no-print">
            <div className="flex flex-wrap items-center gap-2">
              <UiButton
                size="sm"
                variant="outline"
                onClick={() =>
                  printCurrentViewWithTitle(
                    `Termo_Devolucao_${rental.numero}_${rental.clienteNome}`,
                    'a4-portrait'
                  )
                }
              >
                <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
                Imprimir termo
              </UiButton>
              <UiButton
                size="sm"
                variant="gold"
                disabled={exportingPdf}
                onClick={() => {
                  if (exportingPdf) return;
                  setExportingPdf(true);
                  setPdfFeedback(null);
                  void exportCurrentViewAsPdf(
                    `Termo_Devolucao_${rental.numero}_${rental.clienteNome}`,
                    'a4-portrait'
                  )
                    .then((result) => {
                      const feedback = formatPdfExportFeedback(result);
                      if (feedback) setPdfFeedback(feedback);
                    })
                    .finally(() => setExportingPdf(false));
                }}
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
              </UiButton>
            </div>
            <div className="flex gap-2">
              <UiButton variant="secondary" size="sm" onClick={onClose}>
                Cancelar
              </UiButton>
              <UiButton
                size="sm"
                disabled={!returnValidation.ok}
                onClick={() => {
                  if (!returnValidation.ok) return;
                  const recordedAtIso = new Date().toISOString();
                  const attachedPhotos: ReturnDamagePhoto[] = returnLines
                    .map((line) => {
                      const url = damagePhotos[line.id];
                      if (!url) return null;
                      return {
                        lineId: line.id,
                        produtoId: line.productId,
                        produtoNome: line.nome,
                        photoDataUrl: url,
                        recordedAtIso,
                      };
                    })
                    .filter((x): x is ReturnDamagePhoto => Boolean(x));

                  onReturn(rows, justificativa, {
                    waiveDamages,
                    damagePhotos: attachedPhotos,
                    scannedUnits: Object.values(returnScannedUnitLinks),
                  });
                  onClose();
                }}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                Concluir devolução
              </UiButton>
            </div>
          </div>
        </div>
      )}
    </UiModal>
  );
};
