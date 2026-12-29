import { describe, expect, it } from 'vitest';
import {
  computeRentalQuickFilterCounts,
  filterRentalsList,
} from '../src/modules/locacao/rentalFilters';
import type { RentalContract } from '../src/modules/locacao/types';

function makeRental(overrides: Partial<RentalContract>): RentalContract {
  return {
    id: overrides.id ?? 'loc-1',
    numero: overrides.numero ?? 'LOC-2026-0001',
    clienteId: 'cli-1',
    clienteNome: overrides.clienteNome ?? 'Mariana Costa',
    clienteTelefone: overrides.clienteTelefone ?? '(11) 98888-7777',
    clienteDeRisco: false,
    autorizadosResumo: '',
    eventoTipo: overrides.eventoTipo ?? 'Casamento',
    convidados: 100,
    dataRetirada: '2026-12-27',
    horaRetirada: '10:00',
    dataEvento: '2026-12-28',
    horaEvento: '18:00',
    dataDevolucaoPrevista: overrides.dataDevolucaoPrevista ?? '2026-12-29',
    horaDevolucao: '12:00',
    janelaEntrega: 'Manhã',
    localEvento: overrides.localEvento ?? 'Salão Cristal',
    enderecoEntrega: overrides.enderecoEntrega ?? 'Rua das Flores, 120',
    equipeResponsavel: 'Equipe A',
    itens: overrides.itens ?? [
      {
        id: 'line-1',
        productId: 'prd-1',
        codigo: 'CAD-001',
        nome: 'Cadeira Tiffany',
        tipo: 'produto',
        quantidade: 50,
        valorUnitarioCents: 1500,
        valorReposicaoCents: 12000,
        checkedOutQty: 0,
        returnedOkQty: 0,
        returnedBrokenQty: 0,
        returnedLostQty: 0,
      },
    ],
    subtotalCents: 75000,
    descontoCents: 0,
    freteCents: 0,
    montagemCents: 0,
    taxaUrgenciaCents: 0,
    caucaoCents: 0,
    cobrancaDanosCents: 0,
    totalCents: 75000,
    sinalPercent: 50,
    sinalSugeridoCents: 37500,
    valorPagoCents: 37500,
    saldoCents: overrides.saldoCents ?? 37500,
    vencimentoSaldo: '2026-12-27',
    status: overrides.status ?? 'confirmada',
    statusPagamento: 'sinal_pago',
    contratoAssinado: overrides.contratoAssinado ?? false,
    pagamentos: [],
    historico: [],
    criadoEm: '2026-12-01T10:00:00.000Z',
    atualizadoEm: '2026-12-01T10:00:00.000Z',
    demonstracao: false,
  };
}

describe('Locações · Busca e filtros rápidos', () => {
  const sample: RentalContract[] = [
    makeRental({
      id: 'r1',
      numero: 'LOC-2026-0101',
      clienteNome: 'Ana Beatriz',
      clienteTelefone: '(11) 97777-1111',
      localEvento: 'Chácara Bela Vista',
      status: 'confirmada',
      contratoAssinado: false,
      saldoCents: 20000,
    }),
    makeRental({
      id: 'r2',
      numero: 'LOC-2026-0102',
      clienteNome: 'Carlos Eduardo',
      clienteTelefone: '(21) 96666-2222',
      localEvento: 'Buffet Imperial',
      status: 'na_rua',
      contratoAssinado: true,
      saldoCents: 0,
      dataDevolucaoPrevista: '2026-12-28',
    }),
    makeRental({
      id: 'r3',
      numero: 'LOC-2026-0103',
      clienteNome: 'Fernanda Lima',
      status: 'na_rua',
      contratoAssinado: false,
      saldoCents: 15000,
      dataDevolucaoPrevista: '2026-12-30',
    }),
    makeRental({
      id: 'r4',
      numero: 'LOC-2026-0104',
      clienteNome: 'Cliente Cancelado',
      status: 'cancelada',
      contratoAssinado: false,
      saldoCents: 5000,
      dataDevolucaoPrevista: '2026-12-25',
    }),
  ];

  it('filtra por número, cliente, local e dígitos de telefone dentro da aba ativa', () => {
    expect(
      filterRentalsList(sample, {
        tab: 'Em andamento',
        query: '0101',
        quickFilter: 'todos',
        todayIso: '2026-12-28',
      }).map((r) => r.id)
    ).toEqual(['r1']);

    expect(
      filterRentalsList(sample, {
        tab: 'Pedidos locados',
        query: '966662222',
        quickFilter: 'todos',
        todayIso: '2026-12-28',
      }).map((r) => r.id)
    ).toEqual(['r2']);

    expect(
      filterRentalsList(sample, {
        tab: 'Em andamento',
        query: 'Bela Vista',
        quickFilter: 'todos',
        todayIso: '2026-12-28',
      }).map((r) => r.id)
    ).toEqual(['r1']);
  });

  it('aplica filtros rápidos e calcula contadores sem incluir canceladas em pendências', () => {
    const counts = computeRentalQuickFilterCounts(sample, '2026-12-28');
    expect(counts).toEqual({
      todos: 4,
      sem_assinatura: 2,
      saldo_aberto: 2,
      devolucao_pendente: 1,
    });

    expect(
      filterRentalsList(sample, {
        tab: 'Pedidos locados',
        query: '',
        quickFilter: 'devolucao_pendente',
        todayIso: '2026-12-28',
      }).map((r) => r.id)
    ).toEqual(['r2']);

    expect(
      filterRentalsList(sample, {
        tab: 'Pedidos locados',
        query: '',
        quickFilter: 'saldo_aberto',
        todayIso: '2026-12-28',
      }).map((r) => r.id)
    ).toEqual(['r3']);
  });
});
