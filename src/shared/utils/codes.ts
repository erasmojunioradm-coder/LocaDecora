/**
 * Gerador de códigos internos, códigos de barras (EAN-13 com dígito verificador)
 * e payloads de etiqueta QR do LocaDecora Er. Jr.
 */

export type AssetQrEntity = 'produto' | 'unidade' | 'kit' | 'locacao';
const ASSET_QR_ENTITIES = new Set<AssetQrEntity>(['produto', 'unidade', 'kit', 'locacao']);
export const ASSET_QR_PREFIX = 'LD';

export function generateInternalCode(prefix: string, sequence: number): string {
  const clean = prefix
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4);
  return `${clean || 'ITM'}-${String(Math.max(1, Math.trunc(sequence))).padStart(4, '0')}`;
}

/** Calcula dígito verificador EAN-13 para 12 dígitos numéricos. */
export function computeEan13CheckDigit(first12Digits: string): string {
  const digits = String(first12Digits ?? '').replace(/\D/g, '').padEnd(12, '0').slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(digits[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

/** Gera código de barras EAN-13 interno (prefixo 200 = uso interno loja). */
export function generateInternalEan13(sequence: number): string {
  const body = String(Math.max(1, Math.trunc(sequence))).padStart(9, '0').slice(-9);
  const base12 = `200${body}`;
  return `${base12}${computeEan13CheckDigit(base12)}`;
}

/** Gera string de payload para QR Code de etiqueta patrimonial. */
export function generateAssetQrPayload(entity: AssetQrEntity, code: string): string {
  return `${ASSET_QR_PREFIX}:${entity.toUpperCase()}:${code.trim().toUpperCase()}`;
}

/** Lê de volta entidade e código de um payload de etiqueta QR gerado pelo sistema. */
export function parseAssetQrPayload(
  payload: string,
): { entity: AssetQrEntity; code: string } | null {
  const parts = String(payload ?? '').trim().split(':');
  if (parts.length < 3 || parts[0].toUpperCase() !== ASSET_QR_PREFIX) return null;
  const entity = parts[1].toLowerCase() as AssetQrEntity;
  if (!ASSET_QR_ENTITIES.has(entity)) return null;
  const code = parts.slice(2).join(':').trim().toUpperCase();
  if (!code) return null;
  return { entity, code };
}

/** Gera UUID v4 seguro em navegador e Node. */
export function generateId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
