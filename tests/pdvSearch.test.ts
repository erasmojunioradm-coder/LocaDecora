import { describe, expect, it } from 'vitest';
import type { CatalogItem } from '../src/modules/catalogo/types';
import { filterPdvProducts, resolvePdvScan } from '../src/modules/pdv/pdvSearch';

function makeProduct(overrides: Partial<CatalogItem>): CatalogItem {
  return {
    id: overrides.id ?? 'p-1',
    codigo: overrides.codigo ?? 'PRD-001',
    nome: overrides.nome ?? 'Produto Teste',
    categoriaId: 'cat-1',
    subcategoriaId: null,
    descricao: '',
    tipo: 'ambos',
    unidade: 'un',
    status: 'ativo',
    temas: [],
    cores: [],
    medidas: '',
    pesoKg: null,
    tags: [],
    fotos: [],
    valorLocacaoCents: 1000,
    precoVendaCents: 2000,
    valorReposicaoCents: 5000,
    custoCompraCents: 1000,
    dataCompra: null,
    descontosPorQtd: [],
    sobConsulta: false,
    estoqueTotal: 10,
    estoqueMinimo: 2,
    localDeposito: 'A1',
    folgaHigienizacaoHoras: 0,
    naturezaItem: 'duravel',
    toleranciaQuebraPercent: 0,
    variacoes: [],
    controlePorPeca: false,
    unidades: [],
    modoCobrancaServico: 'fixo',
    duracaoHorasPadrao: null,
    valorPorKmCents: 0,
    similaresIds: [],
    movimentacoes: [],
    criadoEm: '2026-01-01T00:00:00.000Z',
    atualizadoEm: '2026-01-01T00:00:00.000Z',
    excluidoEm: null,
    demonstracao: false,
    ...overrides,
  };
}

describe('PDV · Leitura exata de código de barras, SKU, EAN e QR', () => {
  const catalog: CatalogItem[] = [
    makeProduct({ id: 'p-1', codigo: 'CAD-010', nome: 'Cadeira Modelo CAD-001 Premium' }),
    makeProduct({
      id: 'p-2',
      codigo: 'CAD-001',
      nome: 'Cadeira Tiffany Branca',
      variacoes: [{ id: 'v-1', nome: 'Dourada', cor: 'Dourada', tamanho: 'Padrão', sku: 'CAD-001-DR', estoqueTotal: 4 }],
      unidades: [
        {
          id: 'u-1',
          numeroPatrimonio: 'PAT-9001',
          codigoBarras: '7890000001234',
          qrPayload: 'LD:UN:PAT-9001',
          status: 'disponivel',
          locacoesCount: 0,
          avariasCount: 0,
          receitaAcumuladaCents: 0,
        },
      ],
    }),
    makeProduct({ id: 'p-3', codigo: 'MES-001', nome: 'Mesa Redonda 8 lugares' }),
    makeProduct({ id: 'p-4', codigo: 'MES-002', nome: 'Mesa Retangular 6 lugares' }),
  ];

  it('prioriza correspondência exata de código antes de nomes que contenham o mesmo texto', () => {
    const filtered = filterPdvProducts(catalog, 'cad-001');
    expect(filtered[0]?.id).toBe('p-2');

    const res = resolvePdvScan(catalog, '  cad-001 ');
    expect(res).toEqual({
      status: 'matched',
      item: catalog[1],
      matchedBy: 'codigo',
    });
  });

  it('encontra produto por SKU de variação, EAN-13, patrimônio e QR Code', () => {
    expect(resolvePdvScan(catalog, 'CAD-001-DR')).toMatchObject({ status: 'matched', item: catalog[1] });
    expect(resolvePdvScan(catalog, '7890000001234')).toMatchObject({ status: 'matched', item: catalog[1] });
    expect(resolvePdvScan(catalog, 'pat-9001')).toMatchObject({ status: 'matched', item: catalog[1] });
    expect(resolvePdvScan(catalog, 'LD:UN:PAT-9001')).toMatchObject({ status: 'matched', item: catalog[1] });
  });

  it('bloqueia seleção automática quando busca parcial é ambígua e adiciona quando é única', () => {
    expect(resolvePdvScan(catalog, 'mesa')).toEqual({ status: 'ambiguous', count: 2 });
    expect(resolvePdvScan(catalog, 'Redonda')).toMatchObject({
      status: 'matched',
      item: catalog[2],
      matchedBy: 'unico',
    });
    expect(resolvePdvScan(catalog, '9999999999999')).toEqual({ status: 'not_found' });
  });
});
