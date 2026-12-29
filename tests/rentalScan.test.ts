import { describe, expect, it } from 'vitest';
import type { CatalogItem } from '../src/modules/catalogo/types';
import { resolveRentalLineScan } from '../src/modules/locacao/rentalScan';
import type { RentalItemLine } from '../src/modules/locacao/types';

function makeLine(overrides: Partial<RentalItemLine> = {}): RentalItemLine {
  return {
    id: 'li-1',
    productId: 'prd-1',
    codigo: 'CAD-001',
    nome: 'Cadeira Tiffany Branca',
    tipo: 'produto',
    quantidade: 10,
    valorUnitarioCents: 1400,
    valorReposicaoCents: 18500,
    checkedOutQty: 10,
    returnedOkQty: 0,
    returnedBrokenQty: 0,
    returnedLostQty: 0,
    ...overrides,
  };
}

function makeCatalogItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: 'prd-1',
    codigo: 'CAD-001',
    nome: 'Cadeira Tiffany Branca',
    categoriaId: 'cat-1',
    subcategoriaId: null,
    descricao: '',
    tipo: 'locacao',
    unidade: 'un',
    status: 'ativo',
    temas: [],
    cores: [],
    medidas: '',
    pesoKg: null,
    tags: [],
    fotos: [],
    valorLocacaoCents: 1400,
    precoVendaCents: 0,
    valorReposicaoCents: 18500,
    custoCompraCents: 8000,
    dataCompra: null,
    descontosPorQtd: [],
    sobConsulta: false,
    estoqueTotal: 50,
    estoqueMinimo: 5,
    localDeposito: 'Depósito A',
    folgaHigienizacaoHoras: 0,
    naturezaItem: 'duravel',
    toleranciaQuebraPercent: 0,
    variacoes: [
      {
        id: 'var-1',
        nome: 'Branca',
        sku: 'CAD-001-BR',
        cor: 'Branca',
        tamanho: 'Padrão',
        estoqueTotal: 50,
      },
    ],
    controlePorPeca: true,
    unidades: [
      {
        id: 'un-1',
        numeroPatrimonio: 'PAT-0091',
        codigoBarras: '7891000200015',
        qrPayload: 'LD:PRD-1:PAT-0091',
        status: 'em_locacao',
        locacoesCount: 3,
        avariasCount: 0,
        receitaAcumuladaCents: 4200,
      },
    ],
    modoCobrancaServico: 'fixo',
    duracaoHorasPadrao: null,
    valorPorKmCents: 0,
    similaresIds: [],
    movimentacoes: [],
    criadoEm: '2026-12-01T10:00:00.000Z',
    atualizadoEm: '2026-12-01T10:00:00.000Z',
    excluidoEm: null,
    demonstracao: false,
    ...overrides,
  };
}

describe('resolveRentalLineScan', () => {
  it('encontra item da locação por código exato, SKU de variação, EAN-13, patrimônio ou QR', () => {
    const lines = [makeLine()];
    const catalog = [makeCatalogItem()];

    expect(resolveRentalLineScan('cad-001', lines, catalog)).toMatchObject({
      status: 'matched',
      matchedBy: 'codigo',
    });
    expect(resolveRentalLineScan('CAD-001-BR', lines, catalog)).toMatchObject({
      status: 'matched',
      matchedBy: 'variacao',
    });
    expect(resolveRentalLineScan('7891000200015', lines, catalog)).toMatchObject({
      status: 'matched',
      matchedBy: 'unidade',
    });
    expect(resolveRentalLineScan('PAT-0091', lines, catalog)).toMatchObject({
      status: 'matched',
      matchedBy: 'unidade',
    });
    expect(resolveRentalLineScan('LD:PRD-1:PAT-0091', lines, catalog)).toMatchObject({
      status: 'matched',
      matchedBy: 'unidade',
    });
  });

  it('sinaliza quando o código pertence a outro produto que não está nesta locação', () => {
    const lines = [makeLine()];
    const catalog = [
      makeCatalogItem(),
      makeCatalogItem({
        id: 'prd-2',
        codigo: 'BOL-001',
        nome: 'Boleira Cerâmica',
        variacoes: [],
        unidades: [],
      }),
    ];

    expect(resolveRentalLineScan('BOL-001', lines, catalog)).toEqual({
      status: 'not_in_rental',
      foreignProductName: 'Boleira Cerâmica',
    });
    expect(resolveRentalLineScan('NAO-EXISTE', lines, catalog)).toEqual({
      status: 'not_found',
    });
  });
});
