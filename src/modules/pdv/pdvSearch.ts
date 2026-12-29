import type { CatalogItem } from '../catalogo/types';

function norm(value: string | null | undefined): string {
  return (value ?? '').trim().toUpperCase();
}

export function isExactCodeMatch(item: CatalogItem, normalizedQuery: string): boolean {
  if (!normalizedQuery) return false;
  if (norm(item.codigo) === normalizedQuery) return true;
  if (item.variacoes.some((v) => norm(v.sku) === normalizedQuery)) return true;
  return item.unidades.some(
    (u) =>
      norm(u.codigoBarras) === normalizedQuery ||
      norm(u.numeroPatrimonio) === normalizedQuery ||
      norm(u.qrPayload) === normalizedQuery
  );
}

function getMatchRank(item: CatalogItem, normalizedQuery: string): number {
  if (!normalizedQuery) return 10;
  if (norm(item.codigo) === normalizedQuery) return 0;
  if (item.variacoes.some((v) => norm(v.sku) === normalizedQuery)) return 1;
  if (
    item.unidades.some(
      (u) =>
        norm(u.codigoBarras) === normalizedQuery ||
        norm(u.numeroPatrimonio) === normalizedQuery ||
        norm(u.qrPayload) === normalizedQuery
    )
  ) {
    return 2;
  }
  if (norm(item.codigo).startsWith(normalizedQuery)) return 3;
  if (norm(item.nome) === normalizedQuery) return 4;
  if (norm(item.nome).startsWith(normalizedQuery)) return 5;
  if (norm(item.codigo).includes(normalizedQuery)) return 6;
  if (item.variacoes.some((v) => norm(v.sku).includes(normalizedQuery))) return 7;
  if (
    item.unidades.some(
      (u) =>
        norm(u.codigoBarras).includes(normalizedQuery) ||
        norm(u.numeroPatrimonio).includes(normalizedQuery) ||
        norm(u.qrPayload).includes(normalizedQuery)
    )
  ) {
    return 8;
  }
  if (norm(item.nome).includes(normalizedQuery)) return 9;
  return -1;
}

/**
 * Filtra e ordena produtos do PDV priorizando correspondência exata de código,
 * SKU de variação, EAN/código de barras, patrimônio ou QR Code antes do nome.
 */
export function filterPdvProducts(
  catalog: CatalogItem[],
  query: string,
  limit = 12
): CatalogItem[] {
  const normalized = norm(query);
  if (!normalized) return catalog.slice(0, limit);

  return catalog
    .map((item) => ({ item, rank: getMatchRank(item, normalized) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((entry) => entry.item);
}

export type PdvScanResolution =
  | { status: 'matched'; item: CatalogItem; matchedBy: 'codigo' | 'nome' | 'unico' }
  | { status: 'ambiguous'; count: number }
  | { status: 'not_found' };

/**
 * Resolve uma leitura de código de barras ou Enter na busca do PDV.
 * Evita adicionar o produto errado quando vários itens correspondem a uma busca parcial.
 */
export function resolvePdvScan(catalog: CatalogItem[], query: string): PdvScanResolution {
  const normalized = norm(query);
  if (!normalized) return { status: 'not_found' };

  // 1) Código exato (produto, SKU, EAN-13, patrimônio ou QR) em todo o catálogo
  const exactCode =
    catalog.find((p) => norm(p.codigo) === normalized) ??
    catalog.find((p) => p.variacoes.some((v) => norm(v.sku) === normalized)) ??
    catalog.find((p) =>
      p.unidades.some(
        (u) =>
          norm(u.codigoBarras) === normalized ||
          norm(u.numeroPatrimonio) === normalized ||
          norm(u.qrPayload) === normalized
      )
    );
  if (exactCode) return { status: 'matched', item: exactCode, matchedBy: 'codigo' };

  // 2) Nome exato único
  const exactNames = catalog.filter((p) => norm(p.nome) === normalized);
  if (exactNames.length === 1) {
    return { status: 'matched', item: exactNames[0], matchedBy: 'nome' };
  }

  // 3) Se houver apenas 1 resultado filtrado no catálogo inteiro, adiciona direto
  const matches = filterPdvProducts(catalog, normalized, 25);
  if (matches.length === 1) {
    return { status: 'matched', item: matches[0], matchedBy: 'unico' };
  }
  if (matches.length > 1) {
    return { status: 'ambiguous', count: matches.length };
  }
  return { status: 'not_found' };
}
