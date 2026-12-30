import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  FileDown,
  Lock,
  Mail,
  MessageCircle,
  PenTool,
  Printer,
  ShieldAlert,
  X,
} from 'lucide-react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { UiButton, UiStatusTag } from '../../shared/ui';
import { formatBRL } from '../../shared/utils/money';
import {
  exportCurrentViewAsPdf,
  formatPdfExportFeedback,
  printCurrentViewWithTitle,
} from '../../shared/utils/printDocument';
import { useAccessStore } from '../acesso/accessStore';
import { useCustomersStore } from '../clientes/customersStore';
import type { RentalContract } from '../locacao/types';
import { ContractA4Pages } from './ContractA4Pages';
import {
  buildContractWhatsAppText,
  buildContractWhatsAppUrl,
  suggestContractTemplate,
} from './contractGenerator';
import { isContractLocked, useContractsStore } from './contractsStore';
import { ContractSignatureSidebar } from './ContractSignatureSidebar';
import { CONTRACT_LEGAL_WARNING, CONTRACT_STATUS_META } from './defaults';
import {
  buildSignedAttachmentStorageKey,
  openOrDownloadSignedAttachment,
  saveSignedAttachment,
  validateSignedAttachmentFile,
} from './signedAttachmentStorage';
import type { ContractTemplateKind, SignatureMethod } from './types';

const TEMPLATE_OPTIONS: Array<{ value: ContractTemplateKind; label: string }> = [
  { value: 'entrega_montagem', label: 'Entrega e montagem' },
  { value: 'retirada_cliente', label: 'Retirada pelo cliente' },
  { value: 'kit_tema', label: 'Kit / tema' },
  { value: 'rapida_balcao', label: 'Locação rápida de balcão' },
];

export const ContractPrintPreviewModal: React.FC<{
  open: boolean;
  rental: RentalContract | null;
  actorName: string;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning') => void;
}> = ({ open, rental, actorName, onClose, onNotify }) => {
  const company = useAccessStore((s) => s.company);
  const rentalRules = useAccessStore((s) => s.rentalRules);
  const printHeader = useAccessStore((s) => s.printHeader);
  const printFooter = useAccessStore((s) => s.printFooter);
  const customers = useCustomersStore((s) => s.customers);

  const contracts = useContractsStore((s) => s.contracts);
  const generateFromRental = useContractsStore((s) => s.generateFromRental);
  const signOnScreen = useContractsStore((s) => s.signOnScreen);
  const attachSignedExternalFile = useContractsStore((s) => s.attachSignedExternalFile);
  const updateContractDirect = useContractsStore((s) => s.updateContractDirect);
  const [exportingPdf, setExportingPdf] = useState(false);
  const simulateExternalTamper = useContractsStore((s) => s.simulateExternalTamper);
  const restoreOriginalSeal = useContractsStore((s) => s.restoreOriginalSeal);
  const checkIntegrity = useContractsStore((s) => s.checkIntegrity);

  const [selectedKind, setSelectedKind] = useState<ContractTemplateKind>('entrega_montagem');
  const [rightTab, setRightTab] = useState<'resumo' | 'assinar' | 'trava'>('assinar');
  const [sigMethod, setSigMethod] = useState<SignatureMethod>('tela');

  const [clientSigUrl, setClientSigUrl] = useState('');
  const [companySigUrl, setCompanySigUrl] = useState('');
  const [witness1, setWitness1] = useState('');
  const [witness2, setWitness2] = useState('');

  const [editAttemptTotal, setEditAttemptTotal] = useState('');
  const [lockMessage, setLockMessage] = useState<string | null>(null);

  const customer = useMemo(
    () => (rental ? customers.find((c) => c.id === rental.clienteId) : undefined),
    [customers, rental]
  );

  const doc = useMemo(() => {
    if (!rental) return null;
    const active = contracts.find((c) => c.rentalId === rental.id && c.status !== 'cancelado');
    if (active) return active;
    if (rental.status === 'cancelada') {
      return contracts.find((c) => c.rentalId === rental.id) ?? null;
    }
    return null;
  }, [contracts, rental]);

  const suggestedTemplate = useMemo(
    () => (rental ? suggestContractTemplate(rental) : null),
    [rental]
  );

  useEffect(() => {
    if (open && suggestedTemplate) {
      setSelectedKind(suggestedTemplate.kind);
    }
  }, [open, rental?.id, suggestedTemplate?.kind]);

  if (!open || !rental) return null;

  const isCanceled = rental.status === 'cancelada' || doc?.status === 'cancelado';

  const ensureGenerated = () => {
    if (isCanceled) return doc;
    return generateFromRental(rental, selectedKind, company, customer, rentalRules, actorName);
  };

  const locked = doc ? isContractLocked(doc) : false;
  const integrity = doc && doc.hashSha256 ? checkIntegrity(doc.id) : null;

  const handleSignOnScreen = () => {
    if (isCanceled) {
      onNotify('Locação cancelada: assinatura bloqueada.', 'warning');
      return;
    }
    const active = doc ?? ensureGenerated();
    if (!active) return;
    if (!clientSigUrl || !companySigUrl) {
      onNotify('Desenhe as duas assinaturas (cliente e empresa) para concluir.', 'warning');
      return;
    }
    const res = signOnScreen(
      active.id,
      {
        clienteNome: rental.clienteNome,
        clienteDataUrl: clientSigUrl,
        empresaNome: resolveCompanyDisplayName(company.nomeFantasia),
        empresaDataUrl: companySigUrl,
        testemunha1: witness1.trim() || undefined,
        testemunha2: witness2.trim() || undefined,
      },
      actorName
    );
    if (res.ok) {
      onNotify(
        `Contrato ${active.numero} assinado e travado! Código: ${res.codigoVerificacao}`,
        'success'
      );
      setRightTab('trava');
    }
  };

  const handleFileAttach = async (
    e: React.ChangeEvent<HTMLInputElement>,
    method: Exclude<SignatureMethod, 'tela'>
  ) => {
    if (isCanceled) {
      onNotify('Locação cancelada: anexo bloqueado.', 'warning');
      return;
    }
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const fileCheck = validateSignedAttachmentFile(file.name, file.size);
    if (!fileCheck.ok) {
      onNotify(fileCheck.error || 'Arquivo inválido.', 'warning');
      return;
    }
    const active = doc ?? ensureGenerated();
    if (!active) return;

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const storageKey = buildSignedAttachmentStorageKey(active.id, file.name);
      const saved = await saveSignedAttachment({
        storageKey,
        fileName: file.name,
        mimeType: file.type,
        bytes,
      });
      if (!saved.ok || !saved.storageKey) {
        onNotify(saved.error || 'Não foi possível salvar o arquivo assinado.', 'warning');
        return;
      }
      const res = attachSignedExternalFile(active.id, method, file.name, file.size, actorName, {
        storageKey: saved.storageKey,
        mimeType: file.type || undefined,
        fileSha256: saved.sha256,
      });
      if (res.ok) {
        onNotify(
          `Arquivo "${file.name}" salvo em disco e selado com SHA-256!`,
          'success'
        );
        setRightTab('trava');
      }
    } catch {
      onNotify('Falha ao ler o arquivo selecionado. Tente novamente.', 'warning');
    }
  };

  const handleOpenAttachment = async () => {
    if (!doc?.arquivoExternoStorageKey) return;
    const res = await openOrDownloadSignedAttachment(doc.arquivoExternoStorageKey, {
      fileName: doc.arquivoExternoNome,
      mimeType: doc.arquivoExternoMimeType,
      expectedSha256: doc.arquivoExternoSha256,
    });
    if (!res.ok) {
      onNotify(res.error || 'Não foi possível abrir o arquivo anexado.', 'warning');
    } else if (res.mode === 'download') {
      onNotify(`Download iniciado: ${doc.arquivoExternoNome ?? 'contrato assinado'}.`, 'success');
    }
  };

  const handleAttemptEdit = () => {
    if (isCanceled) {
      setLockMessage('Contrato cancelado: edição bloqueada apenas para consulta.');
      onNotify('Contrato cancelado não pode ser editado.', 'warning');
      return;
    }
    const active = doc ?? ensureGenerated();
    if (!active) return;
    const nextCents = Math.max(100, Math.round(Number(editAttemptTotal.replace(',', '.')) * 100) || active.totalCents + 1000);
    const result = updateContractDirect(active.id, { totalCents: nextCents }, actorName);
    if (!result.ok) {
      setLockMessage(result.error ?? 'Edição bloqueada.');
      onNotify('Bloqueado: contrato assinado só muda por Aditivo!', 'warning');
    } else {
      setLockMessage('Rascunho ainda não assinado: edição permitida.');
      onNotify('Valor do rascunho atualizado.', 'info');
    }
  };

  const handleCopyWhatsApp = async () => {
    const active = doc ?? ensureGenerated();
    if (!active) {
      onNotify('Locação cancelada sem contrato gerado.', 'warning');
      return;
    }
    const text = buildContractWhatsAppText(active);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      onNotify(`Resumo do contrato ${active.numero} copiado para WhatsApp!`, 'success');
    } catch {
      onNotify('Resumo gerado! Permita a área de transferência para copiar.', 'warning');
    }
  };

  const handleSendWhatsApp = () => {
    const active = doc ?? ensureGenerated();
    if (!active) {
      onNotify('Locação cancelada sem contrato gerado.', 'warning');
      return;
    }
    const text = buildContractWhatsAppText(active);
    const phone = active.clienteTelefone || rental.clienteTelefone || customer?.telefone || '';
    const { url, hasPhone } = buildContractWhatsAppUrl(phone, text);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
    onNotify(
      hasPhone
        ? `Abrindo WhatsApp para ${active.clienteNome} com o contrato ${active.numero}.`
        : `Abrindo WhatsApp — escolha o contato para enviar o contrato ${active.numero}.`,
      'info'
    );
  };

  const handleMailto = () => {
    const active = doc ?? ensureGenerated();
    if (!active) {
      onNotify('Locação cancelada sem contrato gerado.', 'warning');
      return;
    }
    const subject = encodeURIComponent(
      `Contrato ${active.numero} — ${resolveCompanyDisplayName(company.nomeFantasia)}`
    );
    const body = encodeURIComponent(buildContractWhatsAppText(active));
    const to = encodeURIComponent(active.clienteEmail || '');
    const mailtoUrl = `mailto:${to}?subject=${subject}&body=${body}`;
    const anchor = document.createElement('a');
    anchor.href = mailtoUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    onNotify('Abrindo seu programa de e-mail com o contrato preenchido.', 'info');
  };

  const handlePrint = () => {
    const active = doc ?? (isCanceled ? null : ensureGenerated());
    if (!active) {
      onNotify('Locação cancelada sem contrato gerado para impressão.', 'warning');
      return;
    }
    printCurrentViewWithTitle(
      `Contrato_${active.numero}_${active.clienteNome}`,
      'a4-portrait'
    );
  };

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    const active = doc ?? (isCanceled ? null : ensureGenerated());
    if (!active) {
      onNotify('Locação cancelada sem contrato gerado para salvar em PDF.', 'warning');
      return;
    }
    setExportingPdf(true);
    try {
      const result = await exportCurrentViewAsPdf(
        `Contrato_${active.numero}_${active.clienteNome}`,
        'a4-portrait'
      );
      const feedback = formatPdfExportFeedback(result);
      if (feedback) {
        onNotify(feedback.message, feedback.tone);
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const stMeta = doc ? CONTRACT_STATUS_META[doc.status] : CONTRACT_STATUS_META.rascunho;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#071342]/60 backdrop-blur-[2px] p-2 sm:p-4 ld-print-overlay"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[78rem] h-[94vh] sm:h-[92vh] bg-[#F1F5FC] rounded-2xl border border-[#DCE3F2] shadow-2xl overflow-hidden flex flex-col ld-print-shell">
        {/* Topo */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-white border-b border-[#DCE3F2] shrink-0 ld-no-print">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[1rem] font-bold text-[#0E1A3B] truncate">
                  {doc ? `Contrato ${doc.numero} (v${doc.versao})` : `Gerar contrato · ${rental.numero}`}
                </h2>
                <UiStatusTag label={stMeta.label} bg={stMeta.bg} color={stMeta.color} />
                {locked && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0E1A3B] text-white text-[0.68rem] font-semibold">
                    <Lock className="w-3 h-3" />
                    Travado
                  </span>
                )}
              </div>
              <p className="text-[0.72rem] text-[#526082] truncate">
                {rental.clienteNome} · Valor único: {formatBRL(rental.totalCents)} · {CONTRACT_LEGAL_WARNING}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <UiButton
              size="sm"
              variant="secondary"
              onClick={handleSendWhatsApp}
              className="border border-[#86EFAC] bg-[#E7F8EE] text-[#15803D] hover:bg-[#DCFCE7]"
              title="Abrir WhatsApp com o resumo do contrato preenchido"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </UiButton>
            <UiButton
              size="sm"
              variant="secondary"
              onClick={() => void handleCopyWhatsApp()}
              title="Copiar resumo do contrato para colar manualmente"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar resumo
            </UiButton>
            <UiButton size="sm" variant="secondary" onClick={handleMailto}>
              <Mail className="w-3.5 h-3.5" />
              E-mail
            </UiButton>
            <UiButton size="sm" variant="outline" onClick={handlePrint}>
              <Printer className="w-3.5 h-3.5 text-[#163BB8]" />
              Imprimir A4
            </UiButton>
            <UiButton
              size="sm"
              variant="gold"
              disabled={exportingPdf}
              onClick={() => void handleDownloadPdf()}
            >
              <FileDown className="w-3.5 h-3.5" />
              {exportingPdf ? 'Gerando...' : 'Baixar PDF'}
            </UiButton>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="p-1.5 rounded-lg text-[#526082] hover:bg-[#F1F5FC] cursor-pointer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Alerta de adulteração se o hash SHA-256 divergir */}
        {integrity && !integrity.valid && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2 bg-[#FEE2E2] border-b border-[#FCA5A5] text-[#991B1B] text-[0.78rem] font-semibold ld-no-print">
            <span className="inline-flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              ALERTA DE INTEGRIDADE: este contrato foi alterado fora do sistema (hash SHA-256 diferente do lacre original)!
            </span>
            <button
              type="button"
              onClick={() => doc && restoreOriginalSeal(doc.id)}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#FCA5A5] text-[0.7rem] hover:bg-[#FEF2F2] cursor-pointer"
            >
              Restaurar original
            </button>
          </div>
        )}

        {/* Corpo: Prévia A4 à esquerda + Painel de assinatura/trava à direita */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_24rem] gap-3 p-3 overflow-y-auto lg:overflow-hidden ld-print-grid">
          {/* Documento A4 com páginas e rubricas */}
          <div className="min-h-0 lg:overflow-auto space-y-4 lg:pr-1 ld-print-document">
            {!doc && isCanceled ? (
              <div className="bg-white rounded-2xl border border-[#FCA5A5] p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-3 h-full">
                <Lock className="w-10 h-10 text-[#B91C1C]" />
                <h3 className="text-[1.05rem] font-bold text-[#0E1A3B]">
                  Locação cancelada sem contrato gerado
                </h3>
                <p className="text-[0.8rem] text-[#526082] max-w-md">
                  Não é possível gerar novos contratos para locações canceladas. O registro permanece bloqueado apenas para histórico.
                </p>
              </div>
            ) : !doc ? (
              <div className="bg-white rounded-2xl border border-[#DCE3F2] p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-4 h-full">
                <PenTool className="w-10 h-10 text-[#163BB8]" />
                <div>
                  <h3 className="text-[1.05rem] font-bold text-[#0E1A3B]">
                    Escolha o modelo para gerar o contrato completo
                  </h3>
                  <p className="text-[0.8rem] text-[#526082] max-w-md mt-1">
                    O sistema preenche automaticamente as 16 cláusulas numeradas e os 4 anexos (Romaneio, Tabela de danos, Termo de devolução e Política de cancelamento).
                  </p>
                  {suggestedTemplate && (
                    <p className="text-[0.72rem] text-[#163BB8] font-semibold mt-2">
                      Sugestão automática:{' '}
                      {TEMPLATE_OPTIONS.find((o) => o.value === suggestedTemplate.kind)?.label} (
                      {suggestedTemplate.reason}).
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-md">
                  {TEMPLATE_OPTIONS.map((opt) => {
                    const isSuggested = suggestedTemplate?.kind === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setSelectedKind(opt.value)}
                        className={`px-3 py-2.5 rounded-xl border text-[0.8rem] font-semibold cursor-pointer flex items-center justify-center gap-1.5 ${
                          selectedKind === opt.value
                            ? 'bg-[#E8EEFC] border-[#163BB8] text-[#163BB8]'
                            : 'bg-white border-[#CED8EC] text-[#0E1A3B] hover:bg-[#F5F8FE]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {isSuggested && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#FEF3C7] text-[#B45309] text-[0.68rem] font-bold">
                            Sugerido
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <UiButton variant="gold" onClick={() => void ensureGenerated()}>
                  Gerar contrato completo agora
                </UiButton>
              </div>
            ) : (
              <ContractA4Pages
                doc={doc}
                company={company}
                printHeader={printHeader}
                printFooter={printFooter}
              />
            )}
          </div>

          <ContractSignatureSidebar
            rightTab={rightTab}
            onChangeRightTab={setRightTab}
            sigMethod={sigMethod}
            onChangeSigMethod={setSigMethod}
            isCanceled={isCanceled}
            locked={locked}
            doc={doc}
            clienteNome={rental.clienteNome}
            companyDisplayName={resolveCompanyDisplayName(company.nomeFantasia)}
            rentalHashContrato={rental.hashContrato}
            onChangeClientSig={setClientSigUrl}
            onChangeCompanySig={setCompanySigUrl}
            witness1={witness1}
            witness2={witness2}
            onChangeWitness1={setWitness1}
            onChangeWitness2={setWitness2}
            onSignOnScreen={handleSignOnScreen}
            onFileAttach={handleFileAttach}
            integrity={integrity}
            onOpenAttachment={() => void handleOpenAttachment()}
            editAttemptTotal={editAttemptTotal}
            onChangeEditAttemptTotal={setEditAttemptTotal}
            onAttemptEdit={handleAttemptEdit}
            lockMessage={lockMessage}
            onSimulateExternalTamper={(contractId) => {
              simulateExternalTamper(contractId);
              onNotify('Simulada alteração externa do arquivo — veja o alerta vermelho!', 'warning');
            }}
          />
        </div>
      </div>
    </div>
  );
};
