import React from 'react';
import {
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  CreditCard,
  FileText,
  Lock,
  PackageCheck,
  Receipt,
  Search,
  X,
} from 'lucide-react';
import {
  UiButton,
  UiCard,
  UiPagination,
  UiStatusTag,
} from '../../shared/ui';
import { formatBRL } from '../../shared/utils/money';
import type { RentalRules } from '../acesso/types';
import { isContractLocked } from '../contratos/contractsStore';
import type { RentalContractDocument } from '../contratos/types';
import { PAYMENT_STATUS_META, RENTAL_STATUS_META } from './defaults';
import type { RentalQuickFilter } from './rentalFilters';
import { computeQuantityLockInfo } from './rentalPricing';
import { CANCELABLE_RENTAL_STATUSES } from './rentalsStore';
import type { RentalContract } from './types';

export interface RentalsListCardProps {
  activeTab: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  quickFilter: RentalQuickFilter;
  onQuickFilterChange: (filter: RentalQuickFilter) => void;
  quickCounts: Record<RentalQuickFilter, number>;
  paged: RentalContract[];
  totalItems: number;
  safePage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  contracts: RentalContractDocument[];
  rentalRules: RentalRules;
  onOpenContract: (rental: RentalContract) => void;
  onOpenPayment: (rental: RentalContract) => void;
  onOpenReceipt: (rental: RentalContract) => void;
  onOpenOperation: (rental: RentalContract, mode: 'saida' | 'devolucao') => void;
  onOpenCancel: (rental: RentalContract) => void;
  onDuplicate: (rental: RentalContract) => void;
}

export const RentalsListCard: React.FC<RentalsListCardProps> = ({
  activeTab,
  searchQuery,
  onSearchChange,
  quickFilter,
  onQuickFilterChange,
  quickCounts,
  paged,
  totalItems,
  safePage,
  totalPages,
  onPageChange,
  contracts,
  rentalRules,
  onOpenContract,
  onOpenPayment,
  onOpenReceipt,
  onOpenOperation,
  onOpenCancel,
  onDuplicate,
}) => {
  return (
    <UiCard className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#DCE3F2] bg-white flex flex-wrap items-center justify-between gap-2.5 shrink-0 ld-no-print">
        <div className="relative flex-1 min-w-[14rem] max-w-md">
          <Search className="w-4 h-4 text-[#7C88A8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar por nº LOC, cliente, telefone, local ou item..."
            className="w-full pl-9 pr-8 py-1.5 rounded-lg border border-[#CED8EC] bg-[#F5F8FE] text-[0.78rem] text-[#0E1A3B] focus:bg-white focus:border-[#163BB8] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#7C88A8] hover:text-[#0E1A3B] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'todos', label: 'Todas', show: true },
              { id: 'sem_assinatura', label: 'Sem assinatura', show: activeTab !== 'Histórico' },
              { id: 'saldo_aberto', label: 'Saldo em aberto', show: true },
              { id: 'devolucao_pendente', label: 'Devolução hoje/atrasada', show: activeTab === 'Pedidos locados' },
            ] as Array<{ id: RentalQuickFilter; label: string; show: boolean }>
          )
            .filter((opt) => opt.show)
            .map((opt) => {
              const active = quickFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onQuickFilterChange(opt.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[0.72rem] font-semibold transition-colors cursor-pointer ld-tabular ${
                    active
                      ? 'bg-[#163BB8] border-[#163BB8] text-white'
                      : 'bg-[#F5F8FE] border-[#DCE3F2] text-[#2E3D66] hover:border-[#163BB8]'
                  }`}
                >
                  {opt.label} ({quickCounts[opt.id]})
                </button>
              );
            })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DCE3F2] bg-[#F5F8FE] text-[0.7rem] font-bold uppercase text-[#526082]">
              <th className="py-2.5 px-4">Contrato / Cliente</th>
              <th className="py-2.5 px-2">Período</th>
              <th className="py-2.5 px-2 text-right">Total / Saldo</th>
              <th className="py-2.5 px-2 text-center">Status</th>
              <th className="py-2.5 px-2 text-center">Pagamento</th>
              <th className="py-2.5 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5FC] text-[0.78rem]">
            {paged.map((r) => {
              const st = RENTAL_STATUS_META[r.status];
              const pg = PAYMENT_STATUS_META[r.statusPagamento];
              const linked = contracts.find(
                (c) => c.rentalId === r.id && c.status !== 'cancelado'
              );
              return (
                <tr key={r.id} className="hover:bg-[#F5F8FE]">
                  <td className="py-2.5 px-4">
                    <p className="font-bold text-[#0E1A3B]">
                      {r.numero} · {r.clienteNome}
                    </p>
                    <p className="text-[0.68rem] text-[#526082]">
                      {r.eventoTipo} · {r.itens.length} item(ns){' '}
                      {r.contratoAssinado ? '· Assinado ✓' : '· Sem assinatura'}
                    </p>
                  </td>
                  <td className="py-2.5 px-2 text-[0.73rem] ld-tabular text-[#2E3D66] whitespace-nowrap">
                    <p>
                      {r.dataRetirada.split('-').reverse().join('/')} →{' '}
                      {r.dataDevolucaoPrevista.split('-').reverse().join('/')}
                    </p>
                    {['rascunho', 'orcamento', 'aguardando_sinal', 'confirmada', 'em_separacao'].includes(r.status) && (() => {
                      const lockInfo = computeQuantityLockInfo(
                        r.dataEvento,
                        rentalRules.fechamentoQuantidadesDias
                      );
                      if (!lockInfo) return null;
                      const shortDate = lockInfo.deadlineIso.slice(5).split('-').reverse().join('/');
                      const cls =
                        lockInfo.state === 'vencida'
                          ? 'text-[#B91C1C] font-semibold'
                          : lockInfo.state === 'urgente'
                            ? 'text-[#B45309] font-semibold'
                            : 'text-[#7C88A8]';
                      return (
                        <p className={`text-[0.65rem] ${cls}`}>
                          Fech. qtd: {shortDate}
                          {lockInfo.state === 'vencida' ? ' (vencido)' : lockInfo.state === 'urgente' ? ' (próximo)' : ''}
                        </p>
                      );
                    })()}
                  </td>
                  <td className="py-2.5 px-2 text-right ld-tabular whitespace-nowrap">
                    <p className="font-bold text-[#0E1A3B]">{formatBRL(r.totalCents)}</p>
                    <p className="text-[0.68rem] text-[#526082]">Saldo: {formatBRL(r.saldoCents)}</p>
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <UiStatusTag label={st.label} bg={st.bg} color={st.color} />
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <UiStatusTag label={pg.label} bg={pg.bg} color={pg.color} />
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <UiButton
                        size="sm"
                        variant="secondary"
                        onClick={() => onOpenContract(r)}
                        title="Gerar, visualizar, imprimir ou assinar contrato"
                      >
                        {linked && isContractLocked(linked) ? (
                          <Lock className="w-3.5 h-3.5 text-[#15803D]" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-[#163BB8]" />
                        )}
                        Contrato
                      </UiButton>
                      {r.saldoCents > 0 && r.status !== 'cancelada' && (
                        <UiButton size="sm" variant="secondary" onClick={() => onOpenPayment(r)}>
                          <CreditCard className="w-3.5 h-3.5" />
                          Receber
                        </UiButton>
                      )}
                      {r.pagamentos.length > 0 && (
                        <UiButton
                          size="sm"
                          variant="secondary"
                          onClick={() => onOpenReceipt(r)}
                          title="Visualizar, imprimir (80mm/A4) ou enviar recibo de pagamento"
                        >
                          <Receipt className="w-3.5 h-3.5 text-[#15803D]" />
                          Recibo
                        </UiButton>
                      )}
                      {['aguardando_sinal', 'confirmada', 'em_separacao', 'pronta'].includes(r.status) && (
                        <UiButton
                          size="sm"
                          onClick={() => onOpenOperation(r, 'saida')}
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          Saída
                        </UiButton>
                      )}
                      {['na_rua', 'em_evento', 'aguardando_devolucao'].includes(r.status) && (
                        <UiButton
                          size="sm"
                          variant="gold"
                          onClick={() => onOpenOperation(r, 'devolucao')}
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          Devolver
                        </UiButton>
                      )}
                      {CANCELABLE_RENTAL_STATUSES.includes(r.status) && (
                        <button
                          type="button"
                          onClick={() => onOpenCancel(r)}
                          className="p-1.5 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                          title="Cancelar locação"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDuplicate(r)}
                        className="p-1.5 rounded-lg text-[#526082] hover:bg-[#F1F5FC] cursor-pointer"
                        title="Repetir evento (duplicar)"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {paged.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[0.8rem] text-[#7C88A8]">
                  <CheckCircle2 className="w-6 h-6 mx-auto mb-1 text-[#CBD5E1]" />
                  Nenhuma locação encontrada com os filtros atuais.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-2.5 border-t border-[#DCE3F2] bg-[#F5F8FE] shrink-0">
        <UiPagination
          page={safePage}
          totalPages={totalPages}
          totalItems={totalItems}
          onChange={onPageChange}
        />
      </div>
    </UiCard>
  );
};
