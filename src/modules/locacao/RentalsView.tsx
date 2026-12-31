import React, { useMemo, useState } from 'react';
import { FileText, Zap } from 'lucide-react';
import { UiButton, UiTabs } from '../../shared/ui';
import { formatBRL } from '../../shared/utils/money';
import { todayLocal } from '../../shared/utils/dates';
import { useAccessStore } from '../acesso/accessStore';
import {
  computeRentalQuickFilterCounts,
  filterRentalsList,
  getRentalsByTab,
  type RentalQuickFilter,
} from './rentalFilters';
import { useRentalsStore } from './rentalsStore';
import { NewRentalWizard } from './NewRentalWizard';
import { PaymentPanelModal } from './PaymentPanelModal';
import { RentalOperationsModal } from './RentalOperationsModal';
import { RentalPaymentReceiptModal } from './RentalPaymentReceiptModal';
import { CancelRentalModal } from './CancelRentalModal';
import { RentalsListCard } from './RentalsListCard';
import { ContractPrintPreviewModal } from '../contratos/ContractPrintPreviewModal';
import { useContractsStore } from '../contratos/contractsStore';
import { useCatalogStore } from '../catalogo/catalogStore';
import { useFinanceStore } from '../financeiro/financeStore';
import { AdvancedRentalsPanel } from './advanced/AdvancedRentalsPanel';
import type { RentalContract } from './types';

const RENTAL_TABS = ['Nova locação', 'Em andamento', 'Pedidos locados', 'Aditivos', 'Histórico'];

export const RentalsView: React.FC<{
  actorName: string;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ actorName, onNotify }) => {
  const rentalRules = useAccessStore((s) => s.rentalRules);
  const rentals = useRentalsStore((s) => s.rentals);
  const duplicateRental = useRentalsStore((s) => s.duplicateRental);
  const recordPayment = useRentalsStore((s) => s.recordPayment);
  const performCheckout = useRentalsStore((s) => s.performCheckout);
  const performReturn = useRentalsStore((s) => s.performReturn);
  const cancelRental = useRentalsStore((s) => s.cancelRental);

  const [activeTab, setActiveTab] = useState('Em andamento');
  const [quickCounter, setQuickCounter] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<RentalQuickFilter>('todos');
  const [page, setPage] = useState(1);

  const [payTarget, setPayTarget] = useState<RentalContract | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<RentalContract | null>(null);
  const [opMode, setOpMode] = useState<'saida' | 'devolucao' | null>(null);
  const [opTarget, setOpTarget] = useState<RentalContract | null>(null);
  const [contractTarget, setContractTarget] = useState<RentalContract | null>(null);
  const [cancelTarget, setCancelTarget] = useState<RentalContract | null>(null);
  const contracts = useContractsStore((s) => s.contracts);
  const todayIso = todayLocal();

  const tabRentals = useMemo(
    () => getRentalsByTab(rentals, activeTab),
    [rentals, activeTab]
  );

  const quickCounts = useMemo(
    () => computeRentalQuickFilterCounts(tabRentals, todayIso),
    [tabRentals, todayIso]
  );

  const list = useMemo(
    () =>
      filterRentalsList(rentals, {
        tab: activeTab,
        query: searchQuery,
        quickFilter,
        todayIso,
      }),
    [rentals, activeTab, searchQuery, quickFilter, todayIso]
  );

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = list.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="w-full h-full flex flex-col gap-3 p-[1.15rem] min-h-0 overflow-hidden bg-[#F1F5FC] ld-print-expand">
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0 ld-no-print">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#FCE7F3] border border-[#FBCFE8] flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5 text-[#B0185A]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[1.2rem] font-bold text-[#0E1A3B] truncate">Locação (Contrato)</h1>
            <p className="text-[0.76rem] text-[#526082] truncate">
              Núcleo operacional de valor único: assistente, bloqueio de datas, pagamentos, saída e devolução.
            </p>
          </div>
        </div>

        <UiButton
          size="sm"
          variant="gold"
          className="ld-no-print"
          onClick={() => {
            setQuickCounter(true);
            setActiveTab('Nova locação');
          }}
        >
          <Zap className="w-3.5 h-3.5" />
          Locação rápida balcão
        </UiButton>
      </div>

      <div className="shrink-0 ld-no-print">
        <UiTabs
          tabs={RENTAL_TABS}
          activeTab={activeTab}
          onChange={(t) => {
            if (t !== 'Nova locação') setQuickCounter(false);
            setActiveTab(t);
            setQuickFilter('todos');
            setPage(1);
          }}
        />
      </div>

      {activeTab === 'Nova locação' && (
        <NewRentalWizard
          actorName={actorName}
          quickCounterMode={quickCounter}
          onFinished={() => {
            setQuickCounter(false);
            setActiveTab('Em andamento');
          }}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'Aditivos' && (
        <AdvancedRentalsPanel actorName={actorName} onNotify={onNotify} />
      )}

      {(activeTab === 'Em andamento' || activeTab === 'Pedidos locados' || activeTab === 'Histórico') && (
        <RentalsListCard
          activeTab={activeTab}
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            setPage(1);
          }}
          quickFilter={quickFilter}
          onQuickFilterChange={(filter) => {
            setQuickFilter(filter);
            setPage(1);
          }}
          quickCounts={quickCounts}
          paged={paged}
          totalItems={list.length}
          safePage={safePage}
          totalPages={totalPages}
          onPageChange={setPage}
          contracts={contracts}
          rentalRules={rentalRules}
          onOpenContract={setContractTarget}
          onOpenPayment={setPayTarget}
          onOpenReceipt={setReceiptTarget}
          onOpenOperation={(rental, mode) => {
            setOpTarget(rental);
            setOpMode(mode);
          }}
          onOpenCancel={setCancelTarget}
          onDuplicate={(r) => {
            try {
              const copy = duplicateRental(r.id, actorName);
              if (copy) onNotify(`Evento repetido como ${copy.numero}!`, 'success');
            } catch (err) {
              onNotify(
                err instanceof Error ? err.message : 'Não foi possível duplicar a locação.',
                'warning'
              );
            }
          }}
        />
      )}

      {payTarget && (
        <PaymentPanelModal
          open={Boolean(payTarget)}
          referenceCode={payTarget.numero}
          suggestedAmountCents={payTarget.saldoCents}
          maxAmountCents={payTarget.saldoCents}
          caucaoSuggestedCents={payTarget.caucaoCents}
          onClose={() => setPayTarget(null)}
          onConfirm={(entries) => {
            try {
              recordPayment(payTarget.id, entries, actorName);
              onNotify(`Pagamento registrado em ${payTarget.numero}!`, 'success');
              return true;
            } catch (err) {
              onNotify(
                err instanceof Error
                  ? err.message
                  : 'Não foi possível registrar o pagamento.',
                'warning'
              );
              return false;
            }
          }}
          onConfirmAndReceipt={(entries) => {
            try {
              const targetId = payTarget.id;
              recordPayment(targetId, entries, actorName);
              const refreshed = useRentalsStore
                .getState()
                .rentals.find((r) => r.id === targetId);
              onNotify(`Pagamento registrado! Recibo pronto para impressão.`, 'success');
              if (refreshed) {
                setReceiptTarget(refreshed);
              }
              return true;
            } catch (err) {
              onNotify(
                err instanceof Error
                  ? err.message
                  : 'Não foi possível registrar o pagamento.',
                'warning'
              );
              return false;
            }
          }}
          onNotify={onNotify}
        />
      )}

      <RentalPaymentReceiptModal
        open={Boolean(receiptTarget)}
        rental={receiptTarget}
        onClose={() => setReceiptTarget(null)}
      />

      <RentalOperationsModal
        mode={opMode}
        rental={opTarget}
        onClose={() => {
          setOpMode(null);
          setOpTarget(null);
        }}
        onCheckout={(recebedor, excecao, scannedUnits) => {
          if (!opTarget) return false;
          try {
            performCheckout(opTarget.id, recebedor, excecao, actorName);
            if (scannedUnits && scannedUnits.length > 0) {
              useCatalogStore
                .getState()
                .applyRentalUnitsCheckout(scannedUnits, opTarget.numero, actorName);
            }
            onNotify(`Saída liberada! ${opTarget.numero} agora está NA RUA.`, 'success');
            return true;
          } catch (err) {
            onNotify(
              err instanceof Error ? err.message : 'Não foi possível liberar a saída.',
              'warning'
            );
            return false;
          }
        }}
        onReturn={(conference, justificativa, options) => {
          if (!opTarget) return;
          const res = performReturn(opTarget.id, conference, justificativa, actorName, options);
          if (!res.ok) {
            onNotify(res.error || 'Não foi possível concluir a devolução.', 'warning');
            return;
          }
          if (options?.scannedUnits && options.scannedUnits.length > 0) {
            useCatalogStore
              .getState()
              .applyRentalUnitsReturn(options.scannedUnits, opTarget.numero, actorName);
          }
          onNotify(
            res.totalDamagesCents > 0
              ? `Devolução concluída com cobrança de reposição: ${formatBRL(res.totalDamagesCents)}.`
              : `Devolução de ${opTarget.numero} concluída sem avarias!`,
            res.totalDamagesCents > 0 ? 'warning' : 'success'
          );
        }}
      />

      <ContractPrintPreviewModal
        open={Boolean(contractTarget)}
        rental={contractTarget}
        actorName={actorName}
        onClose={() => setContractTarget(null)}
        onNotify={onNotify}
      />

      <CancelRentalModal
        rental={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={(motivo) => {
          if (!cancelTarget) return;
          const target = cancelTarget;
          const res = cancelRental(target.id, motivo, actorName);
          if (!res.ok) {
            onNotify(res.error || 'Não foi possível cancelar a locação.', 'warning');
            return;
          }
          useContractsStore
            .getState()
            .cancelContractsByRentalId(target.id, motivo, actorName);
          useFinanceStore
            .getState()
            .releaseDepositsForCancelledRental(target.id, target.numero, actorName);
          if (res.summary && res.summary.reembolsoTotalCents > 0) {
            useFinanceStore.getState().createCancellationRefundPayable({
              rentalId: target.id,
              rentalNumero: target.numero,
              clienteNome: target.clienteNome,
              valorCents: res.summary.reembolsoTotalCents,
              motivo,
              actorName,
            });
          }
          setCancelTarget(null);
          const refundText =
            res.summary && res.summary.reembolsoTotalCents > 0
              ? ` Reembolso de ${formatBRL(res.summary.reembolsoTotalCents)} lançado em Contas a Pagar.`
              : '';
          onNotify(
            `Locação ${target.numero} cancelada e estoque liberado.${refundText}`,
            'success'
          );
        }}
      />
    </div>
  );
};
