import { create } from 'zustand';
import { STORAGE_KEYS } from '../../config/storageKeys';
import {
  isPlainObject,
  registerStoreRehydrator,
  safeReadJson,
  safeWriteJson,
} from '../../shared/storage/safeLocalStorage';
import {
  generateAssetQrPayload,
  generateId,
  generateInternalEan13,
} from '../../shared/utils/codes';
import { parseLocalDateToUtcMs, todayLocal } from '../../shared/utils/dates';
import { roundHalfUp, type Cents } from '../../shared/utils/money';

export type InternalAssetCategory =
  | 'veiculo'
  | 'informatica'
  | 'estrutura_galpao'
  | 'maquinas_ferramentas'
  | 'mobiliario_escritorio'
  | 'outros';

export type InternalAssetStatus = 'ativo' | 'manutencao' | 'baixado' | 'vendido';

export const INTERNAL_ASSET_CATEGORY_META: Record<
  InternalAssetCategory,
  { label: string; defaultLifeMonths: number }
> = {
  veiculo: { label: 'Veículo / Frota', defaultLifeMonths: 60 },
  informatica: { label: 'Informática & Celulares', defaultLifeMonths: 36 },
  estrutura_galpao: { label: 'Estrutura do Galpão', defaultLifeMonths: 120 },
  maquinas_ferramentas: { label: 'Máquinas & Ferramentas', defaultLifeMonths: 60 },
  mobiliario_escritorio: { label: 'Mobiliário de Escritório', defaultLifeMonths: 60 },
  outros: { label: 'Outros Bens', defaultLifeMonths: 60 },
};

export interface InternalPatrimonyAsset {
  id: string;
  codigo: string;
  nome: string;
  categoria: InternalAssetCategory;
  numeroPatrimonio: string;
  codigoBarras: string;
  qrPayload: string;
  numeroSerie: string;
  localizacao: string;
  responsavel: string;
  dataCompra: string;
  notaFiscal: string;
  valorCompraCents: Cents;
  vidaUtilMeses: number;
  saldoFinanciadoCents: Cents;
  garantiaAte: string | null;
  seguroApolice: string;
  seguroVencimento: string | null;
  status: InternalAssetStatus;
  valorVendaCents: Cents;
  observacao: string;
  ultimaConferenciaEm?: string;
  criadoEm: string;
  atualizadoEm: string;
  demonstracao?: boolean;
}

interface PersistedPatrimonyAssetsState {
  assets: InternalPatrimonyAsset[];
  seq: number;
}

const STORAGE_KEY = STORAGE_KEYS.patrimonio;
const MAX_DEPRECIATION_RATIO = 0.85;

function loadState(): PersistedPatrimonyAssetsState {
  const res = safeReadJson(
    STORAGE_KEY,
    (val): val is Partial<PersistedPatrimonyAssetsState> =>
      isPlainObject(val) && Array.isArray(val.assets)
  );
  if (res.status === 'ok') {
    return {
      assets: res.value.assets ?? [],
      seq: typeof res.value.seq === 'number' ? res.value.seq : 700,
    };
  }
  return { assets: [], seq: 700 };
}

function saveState(state: PersistedPatrimonyAssetsState): void {
  safeWriteJson(STORAGE_KEY, state);
}

export function suggestNextInternalAssetCode(assets: InternalPatrimonyAsset[]): string {
  let maxNum = 0;
  for (const a of assets) {
    const match = a.codigo.match(/BEM-(\d+)/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isInteger(n) && n > maxNum) maxNum = n;
    }
  }
  return `BEM-${String(maxNum + 1).padStart(3, '0')}`;
}

export function computeInternalAssetDepreciation(
  asset: InternalPatrimonyAsset,
  todayIso: string = todayLocal()
): { ageMonths: number; depreciatedCents: Cents } {
  if (!asset.dataCompra || asset.valorCompraCents <= 0) {
    return { ageMonths: 0, depreciatedCents: Math.max(0, asset.valorCompraCents) };
  }
  const fromMs = parseLocalDateToUtcMs(asset.dataCompra);
  const toMs = parseLocalDateToUtcMs(todayIso);
  const ageDays = Math.max(0, Math.round((toMs - fromMs) / 86_400_000));
  const ageMonths = Math.floor(ageDays / 30);
  const life = Math.max(12, asset.vidaUtilMeses || 60);
  const ratio = Math.min(MAX_DEPRECIATION_RATIO, ageMonths / life);
  return {
    ageMonths,
    depreciatedCents: Math.max(0, roundHalfUp(asset.valorCompraCents * (1 - ratio))),
  };
}

export interface InternalAssetsStoreState extends PersistedPatrimonyAssetsState {
  saveAsset: (
    input: Omit<
      InternalPatrimonyAsset,
      | 'id'
      | 'codigo'
      | 'numeroPatrimonio'
      | 'codigoBarras'
      | 'qrPayload'
      | 'criadoEm'
      | 'atualizadoEm'
    > & { id?: string; codigo?: string }
  ) => InternalPatrimonyAsset;
  updateAssetStatus: (
    id: string,
    status: InternalAssetStatus,
    options?: { valorVendaCents?: Cents; observacao?: string }
  ) => void;
  scanInternalAsset: (
    codeOrBarcode: string
  ) => { found: boolean; asset?: InternalPatrimonyAsset };
  removeAsset: (id: string) => void;
  resetPatrimonyAssets: () => void;
}

const initial = loadState();

export const usePatrimonyAssetsStore = create<InternalAssetsStoreState>((set, get) => ({
  ...initial,

  saveAsset: (input) => {
    const existing = input.id ? get().assets.find((a) => a.id === input.id) : undefined;
    const now = new Date().toISOString();
    let seq = get().seq;
    const codigo =
      existing?.codigo ||
      (input.codigo && input.codigo.trim().toUpperCase()) ||
      suggestNextInternalAssetCode(get().assets);

    let codigoBarras = existing?.codigoBarras;
    if (!codigoBarras) {
      seq += 1;
      codigoBarras = generateInternalEan13(seq);
    }

    const numeroPatrimonio = existing?.numeroPatrimonio || codigo;
    const qrPayload = existing?.qrPayload || generateAssetQrPayload('unidade', numeroPatrimonio);

    const saved: InternalPatrimonyAsset = {
      ...input,
      id: existing?.id ?? `bem-${generateId().slice(0, 8)}`,
      codigo,
      numeroPatrimonio,
      codigoBarras,
      qrPayload,
      nome: input.nome.trim() || 'Bem interno sem nome',
      vidaUtilMeses:
        input.vidaUtilMeses > 0
          ? input.vidaUtilMeses
          : INTERNAL_ASSET_CATEGORY_META[input.categoria].defaultLifeMonths,
      valorCompraCents: Math.max(0, Math.round(input.valorCompraCents || 0)),
      saldoFinanciadoCents: Math.max(0, Math.round(input.saldoFinanciadoCents || 0)),
      valorVendaCents: Math.max(0, Math.round(input.valorVendaCents || 0)),
      criadoEm: existing?.criadoEm ?? now,
      atualizadoEm: now,
      ultimaConferenciaEm: existing?.ultimaConferenciaEm,
      demonstracao: input.demonstracao ?? existing?.demonstracao ?? false,
    };

    set((state) => {
      const assets = existing
        ? state.assets.map((a) => (a.id === saved.id ? saved : a))
        : [saved, ...state.assets];
      const next = { assets, seq };
      saveState(next);
      return next;
    });

    return saved;
  },

  updateAssetStatus: (id, status, options) => {
    const now = new Date().toISOString();
    set((state) => {
      const assets = state.assets.map((a) => {
        if (a.id !== id) return a;
        return {
          ...a,
          status,
          valorVendaCents:
            options?.valorVendaCents !== undefined ? options.valorVendaCents : a.valorVendaCents,
          observacao: options?.observacao !== undefined ? options.observacao : a.observacao,
          saldoFinanciadoCents: status === 'vendido' || status === 'baixado' ? 0 : a.saldoFinanciadoCents,
          atualizadoEm: now,
        };
      });
      const next = { assets, seq: state.seq };
      saveState(next);
      return next;
    });
  },

  scanInternalAsset: (codeOrBarcode) => {
    const q = codeOrBarcode.trim().toLowerCase();
    if (!q) return { found: false };
    const found = get().assets.find(
      (a) =>
        a.codigo.toLowerCase() === q ||
        a.numeroPatrimonio.toLowerCase() === q ||
        a.codigoBarras.toLowerCase() === q ||
        a.qrPayload.toLowerCase() === q
    );
    if (!found) return { found: false };

    const today = todayLocal();
    const now = new Date().toISOString();
    let updated: InternalPatrimonyAsset | undefined;
    set((state) => {
      const assets = state.assets.map((a) => {
        if (a.id !== found.id) return a;
        updated = { ...a, ultimaConferenciaEm: today, atualizadoEm: now };
        return updated;
      });
      const next = { assets, seq: state.seq };
      saveState(next);
      return next;
    });
    return { found: true, asset: updated };
  },

  removeAsset: (id) => {
    set((state) => {
      const assets = state.assets.filter((a) => a.id !== id);
      const next = { assets, seq: state.seq };
      saveState(next);
      return next;
    });
  },

  resetPatrimonyAssets: () => {
    const reset: PersistedPatrimonyAssetsState = { assets: [], seq: 700 };
    saveState(reset);
    set(reset);
  },
}));

registerStoreRehydrator(STORAGE_KEY, () => {
  usePatrimonyAssetsStore.setState(loadState());
});
