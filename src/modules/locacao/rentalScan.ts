import type { CatalogItem, ProductUnit } from '../catalogo/types';
import type { ThemeKit } from '../kits_galeria/types';
import type { RentalItemLine } from './types';

function norm(value: string | null | undefined): string {
  return (value ?? '').trim().toUpperCase();
}

export type RentalScanResolution =
  | {
      status: 'matched';
      line: RentalItemLine;
      matchedBy: 'codigo' | 'variacao' | 'unidade' | 'kit';
      matchedProductId?: string;
      matchedUnit?: ProductUnit;
    }
  | { status: 'not_in_rental'; foreignProductName?: string }
  | { status: 'not_found' };

/**
 * Localiza um item da conferência (saída ou devolução) a partir de leitura exata de
 * código do item, SKU de variação, EAN/código de barras, patrimônio ou QR Code.
 */
export function resolveRentalLineScan(
  query: string,
  lines: RentalItemLine[],
  catalog: CatalogItem[] = [],
  kits: ThemeKit[] = []
): RentalScanResolution {
  const normalized = norm(query);
  if (!normalized) return { status: 'not_found' };

  // 1) Código exato direto na linha da locação
  const directLine = lines.find((line) => norm(line.codigo) === normalized);
  if (directLine) {
    return { status: 'matched', line: directLine, matchedBy: 'codigo' };
  }

  // 2) Código / variação / unidade (EAN, patrimônio, QR) no catálogo vinculado à linha
  for (const line of lines) {
    if (line.tipo === 'kit') {
      const kit = kits.find((k) => k.id === line.productId);
      if (kit && norm(kit.codigo) === normalized) {
        return { status: 'matched', line, matchedBy: 'kit' };
      }
      continue;
    }

    const item = catalog.find((p) => p.id === line.productId);
    if (!item) continue;

    if (norm(item.codigo) === normalized) {
      return { status: 'matched', line, matchedBy: 'codigo' };
    }
    if (item.variacoes.some((v) => norm(v.sku) === normalized)) {
      return { status: 'matched', line, matchedBy: 'variacao' };
    }
    const matchedUnit = item.unidades.find(
      (u) =>
        norm(u.codigoBarras) === normalized ||
        norm(u.numeroPatrimonio) === normalized ||
        norm(u.qrPayload) === normalized
    );
    if (matchedUnit) {
      return {
        status: 'matched',
        line,
        matchedBy: 'unidade',
        matchedProductId: item.id,
        matchedUnit,
      };
    }
  }

  // 3) Verifica se o código pertence a outro produto do catálogo que não está nesta locação
  const foreignItem =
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
  if (foreignItem) {
    return { status: 'not_in_rental', foreignProductName: foreignItem.nome };
  }

  const foreignKit = kits.find((k) => norm(k.codigo) === normalized);
  if (foreignKit) {
    return { status: 'not_in_rental', foreignProductName: foreignKit.nome };
  }

  return { status: 'not_found' };
}
