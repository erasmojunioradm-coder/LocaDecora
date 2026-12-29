import React, { useEffect, useState } from 'react';
import { UiButton, UiInput, UiModal, UiSelect } from '../../../shared/ui';
import { formatBRL, parseBRLToCents } from '../../../shared/utils/money';
import { logPermissionDenial } from '../../acesso/permissions';
import type { RegisterCashBreakdown } from '../pdvStore';

export type PdvCashModalMode = 'abrir' | 'fechar' | 'mov' | null;

export interface PdvCashModalProps {
  mode: PdvCashModalMode;
  actorName: string;
  currentUserId: string | null;
  requiresPin: boolean;
  canCloseRegister: boolean;
  cashBreakdown: RegisterCashBreakdown;
  verifyUserPin: (userId: string, pin: string) => boolean;
  openRegister: (initialCashCents: number, operador: string) => void;
  addCashMovement: (
    tipo: 'sangria' | 'suprimento',
    valorCents: number,
    motivo: string,
    operador: string
  ) => void;
  closeRegister: (countedCents: number) => { expectedCents: number; diffCents: number } | null;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}

export const PdvCashModal: React.FC<PdvCashModalProps> = ({
  mode,
  actorName,
  currentUserId,
  requiresPin,
  canCloseRegister,
  cashBreakdown,
  verifyUserPin,
  openRegister,
  addCashMovement,
  closeRegister,
  onClose,
  onNotify,
}) => {
  const [cashAmountReais, setCashAmountReais] = useState('');
  const [cashPin, setCashPin] = useState('');
  const [movKind, setMovKind] = useState<'sangria' | 'suprimento'>('sangria');
  const [movReason, setMovReason] = useState('');

  useEffect(() => {
    if (mode) {
      setCashAmountReais('');
      setCashPin('');
      if (mode === 'mov') {
        setMovReason('');
      }
    }
  }, [mode]);

  const handleClose = () => {
    setCashPin('');
    onClose();
  };

  return (
    <UiModal
      open={Boolean(mode)}
      title={mode === 'abrir' ? 'Abrir caixa' : mode === 'fechar' ? 'Fechar caixa' : 'Sangria / Suprimento'}
      onClose={handleClose}
    >
      <div className="space-y-3">
        {mode === 'mov' && (
          <>
            <UiSelect
              label="Tipo"
              value={movKind}
              onChange={(e) => setMovKind(e.target.value as 'sangria' | 'suprimento')}
              options={[
                { value: 'sangria', label: 'Sangria (retirada)' },
                { value: 'suprimento', label: 'Suprimento (entrada)' },
              ]}
            />
            <UiInput label="Motivo" value={movReason} onChange={(e) => setMovReason(e.target.value)} />
          </>
        )}
        {mode === 'fechar' && (
          <div className="space-y-2">
            <div className="text-[0.76rem] text-[#2E3D66] bg-[#F5F8FE] p-3 rounded-xl border border-[#DCE3F2] space-y-1">
              <div className="flex items-center justify-between">
                <span>Abertura do caixa</span>
                <strong>{formatBRL(cashBreakdown.valorInicialCents)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Vendas em dinheiro (turno atual)</span>
                <strong className="text-[#15803D]">+ {formatBRL(cashBreakdown.vendasDinheiroCents)}</strong>
              </div>
              {cashBreakdown.recebimentosLocacaoCents > 0 && (
                <div className="flex items-center justify-between">
                  <span>Recebimentos de locação (dinheiro)</span>
                  <strong className="text-[#15803D]">+ {formatBRL(cashBreakdown.recebimentosLocacaoCents)}</strong>
                </div>
              )}
              {cashBreakdown.suprimentosManuaisCents > 0 && (
                <div className="flex items-center justify-between">
                  <span>Suprimentos</span>
                  <strong className="text-[#15803D]">+ {formatBRL(cashBreakdown.suprimentosManuaisCents)}</strong>
                </div>
              )}
              {cashBreakdown.sangriasManuaisCents > 0 && (
                <div className="flex items-center justify-between">
                  <span>Sangrias</span>
                  <strong className="text-[#B91C1C]">- {formatBRL(cashBreakdown.sangriasManuaisCents)}</strong>
                </div>
              )}
              {cashBreakdown.estornosTurnoAnteriorCents > 0 && (
                <div className="flex items-center justify-between">
                  <span>Estornos de turnos anteriores</span>
                  <strong className="text-[#B91C1C]">- {formatBRL(cashBreakdown.estornosTurnoAnteriorCents)}</strong>
                </div>
              )}
              <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-[#CED8EC] text-[0.82rem] text-[#0E1A3B]">
                <strong>Dinheiro esperado em caixa</strong>
                <strong>{formatBRL(cashBreakdown.esperadoCents)}</strong>
              </div>
            </div>

            {cashBreakdown.vendasLegadoSemVinculoCount > 0 && (
              <p className="text-[0.68rem] text-[#92400E] bg-[#FEF3C7] border border-[#FDE68A] rounded-lg px-2.5 py-1.5">
                {cashBreakdown.vendasLegadoSemVinculoCount} venda(s) antiga(s) sem vínculo de turno não entram neste fechamento para evitar somar caixas anteriores.
              </p>
            )}
          </div>
        )}
        <UiInput
          label={mode === 'fechar' ? 'Valor contado em dinheiro (R$)' : 'Valor (R$)'}
          placeholder={
            mode === 'fechar'
              ? 'Digite o valor contado na gaveta (ex.: 0,00)'
              : mode === 'abrir'
              ? 'Ex.: 0,00 ou 200,00'
              : 'Ex.: 50,00'
          }
          value={cashAmountReais}
          onChange={(e) => setCashAmountReais(e.target.value)}
        />
        {requiresPin && (
          <UiInput
            label="PIN do operador (4 dígitos)"
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="Digite seu PIN"
            value={cashPin}
            onChange={(e) => setCashPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        )}
        <div className="flex justify-end gap-2">
          <UiButton variant="secondary" onClick={handleClose}>
            Cancelar
          </UiButton>
          <UiButton
            variant="gold"
            onClick={() => {
              if (requiresPin) {
                if (!currentUserId || !verifyUserPin(currentUserId, cashPin)) {
                  logPermissionDenial(
                    `Operação de caixa (${mode ?? 'caixa'})`,
                    `PIN inválido ou ausente por ${actorName}`
                  );
                  onNotify('PIN do operador inválido. Informe seu PIN de 4 dígitos.', 'warning');
                  return;
                }
              }
              const parsed = parseBRLToCents(cashAmountReais);
              if (mode === 'abrir') {
                const cents = cashAmountReais.trim() === '' ? 0 : parsed;
                if (cents === null || cents < 0) {
                  onNotify('Informe um valor inicial válido (0,00 ou maior).', 'warning');
                  return;
                }
                openRegister(cents, actorName);
                onNotify(`Caixa aberto com ${formatBRL(cents)}!`, 'success');
              } else if (mode === 'mov') {
                if (parsed === null || parsed <= 0) {
                  onNotify('Informe um valor maior que zero para a movimentação.', 'warning');
                  return;
                }
                try {
                  addCashMovement(movKind, parsed, movReason, actorName);
                  onNotify(`${movKind === 'sangria' ? 'Sangria' : 'Suprimento'} registrada!`, 'info');
                } catch (err) {
                  onNotify(
                    err instanceof Error
                      ? err.message
                      : 'Não foi possível registrar a movimentação de caixa.',
                    'warning'
                  );
                  return;
                }
              } else {
                if (!canCloseRegister) {
                  logPermissionDenial('Fechar caixa', `Tentativa no modal por ${actorName}`);
                  onNotify('Seu perfil não possui permissão para fechar o caixa.', 'warning');
                  return;
                }
                if (cashAmountReais.trim() === '' || parsed === null || parsed < 0) {
                  onNotify('Informe o valor contado em dinheiro antes de fechar o caixa.', 'warning');
                  return;
                }
                const res = closeRegister(parsed);
                if (res) {
                  onNotify(
                    `Caixa fechado! Esperado: ${formatBRL(res.expectedCents)} · Diferença: ${formatBRL(res.diffCents)}.`,
                    res.diffCents === 0 ? 'success' : 'warning'
                  );
                } else {
                  onNotify('Não foi possível fechar o caixa. Verifique sua permissão.', 'warning');
                  return;
                }
              }
              setCashAmountReais('');
              setCashPin('');
              onClose();
            }}
          >
            Confirmar
          </UiButton>
        </div>
      </div>
    </UiModal>
  );
};
