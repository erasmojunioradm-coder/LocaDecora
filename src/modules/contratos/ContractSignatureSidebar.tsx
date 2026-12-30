import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Lock,
  PenTool,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { UiButton, UiInput } from '../../shared/ui';
import { isLegacyContractHash } from './contractHash';
import { SignaturePadCanvas } from './SignaturePadCanvas';
import type { RentalContractDocument, SignatureMethod } from './types';

export interface ContractSignatureSidebarProps {
  rightTab: 'resumo' | 'assinar' | 'trava';
  onChangeRightTab: (tab: 'resumo' | 'assinar' | 'trava') => void;
  sigMethod: SignatureMethod;
  onChangeSigMethod: (method: SignatureMethod) => void;
  isCanceled: boolean;
  locked: boolean;
  doc: RentalContractDocument | null;
  clienteNome: string;
  companyDisplayName: string;
  rentalHashContrato?: string;
  onChangeClientSig: (url: string) => void;
  onChangeCompanySig: (url: string) => void;
  witness1: string;
  witness2: string;
  onChangeWitness1: (v: string) => void;
  onChangeWitness2: (v: string) => void;
  onSignOnScreen: () => void;
  onFileAttach: (
    e: React.ChangeEvent<HTMLInputElement>,
    method: Exclude<SignatureMethod, 'tela'>
  ) => void;
  integrity: { valid: boolean; expectedHash: string; currentHash: string } | null;
  onOpenAttachment: () => void;
  editAttemptTotal: string;
  onChangeEditAttemptTotal: (v: string) => void;
  onAttemptEdit: () => void;
  lockMessage: string | null;
  onSimulateExternalTamper: (contractId: string) => void;
}

export const ContractSignatureSidebar: React.FC<ContractSignatureSidebarProps> = ({
  rightTab,
  onChangeRightTab,
  sigMethod,
  onChangeSigMethod,
  isCanceled,
  locked,
  doc,
  clienteNome,
  companyDisplayName,
  rentalHashContrato,
  onChangeClientSig,
  onChangeCompanySig,
  witness1,
  witness2,
  onChangeWitness1,
  onChangeWitness2,
  onSignOnScreen,
  onFileAttach,
  integrity,
  onOpenAttachment,
  editAttemptTotal,
  onChangeEditAttemptTotal,
  onAttemptEdit,
  lockMessage,
  onSimulateExternalTamper,
}) => {
  return (
    <aside className="bg-white rounded-2xl border border-[#DCE3F2] p-4 flex flex-col gap-3 min-h-0 overflow-auto ld-no-print">
      <div className="grid grid-cols-3 gap-1 bg-[#F1F5FC] p-1 rounded-xl shrink-0">
        {[
          { id: 'assinar', label: 'Assinatura' },
          { id: 'trava', label: 'Trava/Hash' },
          { id: 'resumo', label: 'Histórico' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeRightTab(t.id as typeof rightTab)}
            className={`py-1.5 rounded-lg text-[0.72rem] font-bold cursor-pointer ${
              rightTab === t.id ? 'bg-white text-[#163BB8] shadow-xs' : 'text-[#526082]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {rightTab === 'assinar' && (
        <div className="flex flex-col gap-3">
          <div className="rounded-xl bg-[#E8EEFC] p-2.5 text-[0.7rem] text-[#0D2578]">
            <strong>Assinatura eletrônica simples:</strong> registra data/hora, usuário, código de verificação e hash SHA-256 imutável.
          </div>

          {isCanceled ? (
            <div className="rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] p-3 text-[0.76rem] text-[#991B1B] space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <Lock className="w-4 h-4" />
                Contrato cancelado (somente consulta)
              </p>
              <p className="text-[0.7rem]">
                Assinaturas e alterações estão bloqueadas porque a locação foi cancelada.
              </p>
            </div>
          ) : locked ? (
            <div className="rounded-xl bg-[#E7F8EE] border border-[#BBF7D0] p-3 text-[0.76rem] text-[#15803D] space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Contrato assinado e selado!
              </p>
              <p className="text-[0.7rem]">Código: <strong>{doc?.codigoVerificacao}</strong></p>
              <p className="text-[0.68rem]">
                Método: {doc?.metodoAssinatura === 'tela' ? 'Assinado na tela' : doc?.arquivoExternoNome || 'Arquivo anexado'}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'tela', label: 'Na tela' },
                  { id: 'papel_anexado', label: 'Papel' },
                  { id: 'externa_govbr', label: 'gov.br' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeSigMethod(m.id as SignatureMethod)}
                    className={`py-1.5 rounded-lg border text-[0.7rem] font-semibold cursor-pointer ${
                      sigMethod === m.id
                        ? 'border-[#163BB8] bg-[#E8EEFC] text-[#163BB8]'
                        : 'border-[#CED8EC] text-[#526082]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {sigMethod === 'tela' && (
                <>
                  <SignaturePadCanvas
                    label={`Cliente (${clienteNome})`}
                    onChange={onChangeClientSig}
                  />
                  <SignaturePadCanvas
                    label={`Empresa (${companyDisplayName})`}
                    onChange={onChangeCompanySig}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <UiInput
                      label="Testemunha 1 (opc.)"
                      value={witness1}
                      onChange={(e) => onChangeWitness1(e.target.value)}
                      placeholder="Nome"
                    />
                    <UiInput
                      label="Testemunha 2 (opc.)"
                      value={witness2}
                      onChange={(e) => onChangeWitness2(e.target.value)}
                      placeholder="Nome"
                    />
                  </div>
                  <UiButton variant="gold" onClick={onSignOnScreen}>
                    <PenTool className="w-3.5 h-3.5" />
                    Assinar e travar contrato
                  </UiButton>
                </>
              )}

              {(sigMethod === 'papel_anexado' || sigMethod === 'externa_govbr') && (
                <div className="rounded-xl border border-dashed border-[#B9C7E6] bg-[#F5F8FE] p-4 text-center space-y-2.5">
                  <FileUp className="w-7 h-7 mx-auto text-[#163BB8]" />
                  <p className="text-[0.76rem] font-semibold text-[#0E1A3B]">
                    {sigMethod === 'externa_govbr'
                      ? 'Anexar PDF assinado (ex.: gov.br)'
                      : 'Anexar foto ou PDF assinado em papel'}
                  </p>
                  <p className="text-[0.68rem] text-[#526082]">
                    Dica: primeiro clique em &quot;Baixar PDF&quot; ou &quot;Imprimir A4&quot;, colha a assinatura e anexe o arquivo aqui.
                  </p>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#163BB8] text-white text-[0.75rem] font-semibold cursor-pointer hover:bg-[#102D94]">
                    <FileUp className="w-3.5 h-3.5" />
                    Selecionar arquivo assinado
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={(e) => onFileAttach(e, sigMethod)}
                      className="hidden"
                    />
                  </label>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {rightTab === 'trava' && (
        <div className="flex flex-col gap-3 text-[0.75rem]">
          <div
            className={`rounded-xl border p-3 ${
              integrity?.valid
                ? 'bg-[#E7F8EE] border-[#BBF7D0] text-[#15803D]'
                : integrity && !integrity.valid
                ? 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                : 'bg-[#F5F8FE] border-[#DCE3F2] text-[#526082]'
            }`}
          >
            <p className="font-bold flex items-center gap-1.5">
              {integrity?.valid ? (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Arquivo íntegro (SHA-256 válido)
                </>
              ) : integrity && !integrity.valid ? (
                <>
                  <AlertTriangle className="w-4 h-4" />
                  Adulteração externa detectada!
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  Aguardando assinatura para selar
                </>
              )}
            </p>
            {doc?.hashSha256 && (
              <p className="font-mono text-[0.64rem] break-all mt-1 opacity-85">
                {doc.hashSha256}
              </p>
            )}
            {!doc?.hashSha256 && isLegacyContractHash(rentalHashContrato) && (
              <div className="mt-2 rounded-lg bg-[#FEF3C7] border border-[#FCD34D] p-2 text-[0.68rem] text-[#92400E]">
                <strong>Hash legado (não SHA-256):</strong> registro antigo preservado sem alteração.
                <p className="font-mono text-[0.64rem] break-all mt-0.5">{rentalHashContrato}</p>
              </div>
            )}
          </div>

          {doc?.arquivoExternoNome && (
            <div className="rounded-xl border border-[#DCE3F2] bg-[#F5F8FE] p-3 space-y-2">
              <p className="font-bold text-[#0E1A3B]">Arquivo assinado anexado</p>
              <p className="text-[0.72rem] text-[#2E3D66] break-all">
                {doc.arquivoExternoNome}
                {doc.arquivoExternoTamanhoBytes
                  ? ` (${Math.max(1, Math.round(doc.arquivoExternoTamanhoBytes / 1024))} KB)`
                  : ''}
              </p>
              {doc.arquivoExternoStorageKey ? (
                <>
                  {doc.arquivoExternoSha256 && (
                    <p className="font-mono text-[0.64rem] text-[#526082] break-all">
                      SHA-256 do arquivo: {doc.arquivoExternoSha256}
                    </p>
                  )}
                  <UiButton size="sm" variant="secondary" onClick={onOpenAttachment}>
                    Abrir / baixar arquivo anexado
                  </UiButton>
                </>
              ) : (
                <p className="text-[0.68rem] text-[#92400E] bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-2">
                  Registro antigo: apenas o nome e o tamanho foram guardados antes desta atualização.
                </p>
              )}
            </div>
          )}

          <div className="rounded-xl border border-[#DCE3F2] p-3 space-y-2">
            <p className="font-bold text-[#0E1A3B]">Testar trava de edição pós-assinatura</p>
            <UiInput
              label="Tentar mudar valor total (R$)"
              value={editAttemptTotal}
              onChange={(e) => onChangeEditAttemptTotal(e.target.value)}
              placeholder="Ex.: 999,00"
            />
            <UiButton size="sm" variant="secondary" onClick={onAttemptEdit}>
              <Lock className="w-3.5 h-3.5" />
              Tentar alterar diretamente
            </UiButton>
            {lockMessage && (
              <p className="text-[0.7rem] text-[#B45309] font-medium bg-[#FEF3C7] p-2 rounded-lg">
                {lockMessage}
              </p>
            )}
          </div>

          {import.meta.env.DEV && doc?.hashSha256 && (
            <UiButton
              size="sm"
              variant="secondary"
              onClick={() => onSimulateExternalTamper(doc.id)}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-[#B91C1C]" />
              Simular alteração externa do PDF
            </UiButton>
          )}
        </div>
      )}

      {rightTab === 'resumo' && (
        <div className="flex flex-col gap-2">
          {doc?.historico.map((h) => (
            <div key={h.id} className="rounded-lg border border-[#DCE3F2] p-2.5 text-[0.71rem]">
              <p className="font-bold text-[#0E1A3B]">{h.acao}</p>
              <p className="text-[#526082]">{h.detalhe}</p>
              <p className="text-[0.64rem] text-[#7C88A8] mt-0.5">
                {h.dataHora} · {h.usuario}
              </p>
            </div>
          ))}
          {!doc && (
            <p className="text-[0.76rem] text-[#7C88A8] text-center py-6">
              Gere o contrato para acompanhar o histórico.
            </p>
          )}
        </div>
      )}
    </aside>
  );
};
