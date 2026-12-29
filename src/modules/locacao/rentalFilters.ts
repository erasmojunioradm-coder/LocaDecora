import type { LocalDate } from '../../shared/utils/dates';
import type { RentalContract } from './types';

export type RentalTabFilterKey = 'Em andamento' | 'Pedidos locados' | 'Histórico';

export type RentalQuickFilter =
  | 'todos'
  | 'sem_assinatura'
  | 'saldo_aberto'
  | 'devolucao_pendente';

export function getRentalsByTab(
  rentals: RentalContract[],
  tab: string
): RentalContract[] {
  if (tab === 'Em andamento') {
    return rentals.filter((r) =>
      ['rascunho', 'aguardando_sinal', 'confirmada', 'em_separacao', 'pronta'].includes(r.status)
    );
  }
  if (tab === 'Pedidos locados') {
    return rentals.filter((r) =>
      ['na_rua', 'em_evento', 'aguardando_devolucao'].includes(r.status)
    );
  }
  if (tab === 'Histórico') {
    return rentals.filter((r) => ['devolvida', 'finalizada', 'cancelada'].includes(r.status));
  }
  return rentals;
}

export function matchesRentalSearch(rental: RentalContract, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const digitsQuery = q.replace(/\D/g, '');
  const phoneDigits = (rental.clienteTelefone || '').replace(/\D/g, '');
  if (digitsQuery.length >= 3 && phoneDigits.includes(digitsQuery)) {
    return true;
  }

  return (
    rental.numero.toLowerCase().includes(q) ||
    rental.clienteNome.toLowerCase().includes(q) ||
    (rental.clienteTelefone || '').toLowerCase().includes(q) ||
    (rental.eventoTipo || '').toLowerCase().includes(q) ||
    (rental.localEvento || '').toLowerCase().includes(q) ||
    (rental.enderecoEntrega || '').toLowerCase().includes(q) ||
    rental.itens.some((i) => i.nome.toLowerCase().includes(q) || i.codigo.toLowerCase().includes(q))
  );
}

export function matchesRentalQuickFilter(
  rental: RentalContract,
  quickFilter: RentalQuickFilter,
  todayIso: LocalDate
): boolean {
  if (quickFilter === 'todos') return true;
  if (quickFilter === 'sem_assinatura') {
    return !rental.contratoAssinado && rental.status !== 'cancelada';
  }
  if (quickFilter === 'saldo_aberto') {
    return rental.saldoCents > 0 && rental.status !== 'cancelada';
  }
  if (quickFilter === 'devolucao_pendente') {
    return (
      ['na_rua', 'em_evento', 'aguardando_devolucao'].includes(rental.status) &&
      rental.dataDevolucaoPrevista <= todayIso
    );
  }
  return true;
}

export function computeRentalQuickFilterCounts(
  tabRentals: RentalContract[],
  todayIso: LocalDate
): Record<RentalQuickFilter, number> {
  let semAssinatura = 0;
  let saldoAberto = 0;
  let devolucaoPendente = 0;

  for (const r of tabRentals) {
    if (matchesRentalQuickFilter(r, 'sem_assinatura', todayIso)) semAssinatura += 1;
    if (matchesRentalQuickFilter(r, 'saldo_aberto', todayIso)) saldoAberto += 1;
    if (matchesRentalQuickFilter(r, 'devolucao_pendente', todayIso)) devolucaoPendente += 1;
  }

  return {
    todos: tabRentals.length,
    sem_assinatura: semAssinatura,
    saldo_aberto: saldoAberto,
    devolucao_pendente: devolucaoPendente,
  };
}

export function filterRentalsList(
  rentals: RentalContract[],
  options: {
    tab: string;
    query: string;
    quickFilter: RentalQuickFilter;
    todayIso: LocalDate;
  }
): RentalContract[] {
  const byTab = getRentalsByTab(rentals, options.tab);
  return byTab.filter(
    (r) =>
      matchesRentalSearch(r, options.query) &&
      matchesRentalQuickFilter(r, options.quickFilter, options.todayIso)
  );
}
