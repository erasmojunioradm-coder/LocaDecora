import React from 'react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import { formatDateBR } from '../../shared/utils/dates';
import { formatBRL } from '../../shared/utils/money';
import type { CompanyInfo } from '../acesso/types';
import { CONTRACT_LEGAL_WARNING, CONTRACT_STATUS_META } from './defaults';
import type { ContractRenderedClause, RentalContractDocument } from './types';

export interface ContractA4PagesProps {
  doc: RentalContractDocument;
  company: CompanyInfo;
  printHeader: string;
  printFooter: string;
}

const PAGE1_MAX_CLAUSES = 4;
const PAGE1_MAX_CHARS = 1850;
const MIDDLE_PAGE_MAX_CLAUSES = 6;
const MIDDLE_PAGE_MAX_CHARS = 2650;
const ANNEX_MAX_LINES = 7;

function estimateClauseWeight(clause: ContractRenderedClause): number {
  return 110 + clause.titulo.length + clause.texto.length;
}

function paginateContractClauses(clauses: ContractRenderedClause[]): {
  firstPageClauses: ContractRenderedClause[];
  middlePagesClauses: ContractRenderedClause[][];
} {
  if (clauses.length === 0) {
    return { firstPageClauses: [], middlePagesClauses: [] };
  }

  const firstPageClauses: ContractRenderedClause[] = [];
  let page1Weight = 0;

  let cursor = 0;
  while (cursor < clauses.length && firstPageClauses.length < PAGE1_MAX_CLAUSES) {
    const clause = clauses[cursor];
    const weight = estimateClauseWeight(clause);
    if (firstPageClauses.length >= 2 && page1Weight + weight > PAGE1_MAX_CHARS) {
      break;
    }
    firstPageClauses.push(clause);
    page1Weight += weight;
    cursor += 1;
  }

  const middlePagesClauses: ContractRenderedClause[][] = [];
  while (cursor < clauses.length) {
    const pageClauses: ContractRenderedClause[] = [];
    let pageWeight = 0;

    while (cursor < clauses.length && pageClauses.length < MIDDLE_PAGE_MAX_CLAUSES) {
      const clause = clauses[cursor];
      const weight = estimateClauseWeight(clause);
      if (pageClauses.length >= 1 && pageWeight + weight > MIDDLE_PAGE_MAX_CHARS) {
        break;
      }
      pageClauses.push(clause);
      pageWeight += weight;
      cursor += 1;
    }

    middlePagesClauses.push(pageClauses);
  }

  return { firstPageClauses, middlePagesClauses };
}

function stripLeadingBullet(line: string): string {
  return line.replace(/^\s*[•\-–—]\s*/, '').trim();
}

const PageFooter: React.FC<{
  pageNumber: number;
  totalPages: number;
  verificationCode?: string;
}> = ({ pageNumber, totalPages, verificationCode }) => (
  <footer className="pt-2.5 mt-4 border-t border-[#DCE3F2] flex items-center justify-between gap-4 text-[0.65rem] text-[#526082]">
    <span className="min-w-0">
      Rubrica Locador: ____________ · Rubrica Locatário: ____________
    </span>
    <span className="shrink-0 text-right tabular-nums ld-print-text-right">
      Página {pageNumber} de {totalPages}
      {verificationCode ? ` · Verif.: ${verificationCode}` : ''}
    </span>
  </footer>
);

const ClauseSection: React.FC<{ clause: ContractRenderedClause }> = ({ clause }) => (
  <section className="py-1.5 border-b border-[#EEF2FA] last:border-b-0 space-y-0.5 ld-print-keep">
    <h4 className="text-[0.72rem] font-bold tracking-[0.01em] text-[#0E1A3B] uppercase leading-snug">
      CLÁUSULA {clause.numero} — {clause.titulo}
    </h4>
    <p className="text-[0.7rem] text-[#2B3350] leading-[1.48] text-justify break-words tabular-nums">
      {clause.texto}
    </p>
  </section>
);

export const ContractA4Pages: React.FC<ContractA4PagesProps> = ({
  doc,
  company,
  printHeader,
  printFooter,
}) => {
  const companyDisplayName = resolveCompanyDisplayName(company.nomeFantasia);
  const safeLogoUrl = getSafeCompanyLogoUrl(company.logoDataUrl);
  const statusLabel = CONTRACT_STATUS_META[doc.status]?.label ?? doc.status;
  const itemCount = doc.itensCount || doc.itensResumo.length;

  const { firstPageClauses, middlePagesClauses } = paginateContractClauses(doc.clausulas);
  const totalPages = 1 + middlePagesClauses.length + 1;

  return (
    <>
      {/* Página 1: Cabeçalho institucional, quadro resumo, introdução e primeiras cláusulas */}
      <article className="bg-white rounded-xl border border-[#E5E2F2] shadow-sm p-5 sm:p-7 space-y-3 text-[0.74rem] text-[#0E1A3B] ld-print-page">
        <header className="flex items-start justify-between border-b-2 border-[#163BB8] pb-3 gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {safeLogoUrl && (
              <img
                src={safeLogoUrl}
                alt={companyDisplayName}
                className="h-12 max-w-[132px] object-contain shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="font-serif text-[1.32rem] font-bold text-[#0E1A3B] leading-tight break-words">
                {companyDisplayName}
              </p>
              {(company.razaoSocial || company.documento) && (
                <p className="text-[0.67rem] text-[#526082] mt-0.5 break-words">
                  {[company.razaoSocial, company.documento].filter(Boolean).join(' · ')}
                </p>
              )}
              {printHeader.trim() && (
                <p className="text-[0.67rem] text-[#163BB8] font-semibold mt-0.5 whitespace-pre-line break-words">
                  {printHeader}
                </p>
              )}
            </div>
          </div>
          <div className="shrink-0 max-w-[15rem] text-right ld-print-text-right">
            <p className="font-bold text-[0.86rem] text-[#163BB8] tabular-nums">{doc.numero}</p>
            <p className="text-[0.66rem] text-[#526082] leading-snug break-words">
              Locação {doc.rentalNumero} · Versão {doc.versao}
            </p>
            <p className="text-[0.65rem] text-[#526082] leading-snug break-words">
              Modelo: {doc.templateNome}
            </p>
          </div>
        </header>

        {/* Quadro resumo estruturado */}
        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 ld-print-grid-2 gap-2.5 ld-print-keep">
          <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] px-3 py-2 min-w-0">
            <p className="text-[0.62rem] font-bold tracking-[0.04em] uppercase text-[#163BB8]">
              Locatário(a) e Contato
            </p>
            <p className="text-[0.72rem] font-semibold text-[#0E1A3B] mt-0.5 break-words">
              {doc.clienteNome}
            </p>
            <p className="text-[0.65rem] text-[#526082] break-words tabular-nums">
              Doc.: {doc.clienteDocumento || 'Não informado'} · Tel.: {doc.clienteTelefone || 'Não informado'}
            </p>
          </div>

          <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] px-3 py-2 min-w-0">
            <p className="text-[0.62rem] font-bold tracking-[0.04em] uppercase text-[#163BB8]">
              Cronograma da Locação
            </p>
            <p className="text-[0.68rem] text-[#0E1A3B] mt-0.5 tabular-nums">
              Retirada: <strong>{formatDateBR(doc.dataRetirada)}</strong> · Evento:{' '}
              <strong>{formatDateBR(doc.dataEvento)}</strong>
            </p>
            <p className="text-[0.65rem] text-[#526082] tabular-nums">
              Devolução prevista: <strong>{formatDateBR(doc.dataDevolucaoPrevista)}</strong> ·{' '}
              {itemCount} linha(s) de itens
            </p>
          </div>

          <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] px-3 py-2 min-w-0">
            <p className="text-[0.62rem] font-bold tracking-[0.04em] uppercase text-[#163BB8]">
              Resumo Financeiro (Valor Único)
            </p>
            <p className="text-[0.68rem] text-[#0E1A3B] mt-0.5 tabular-nums">
              Total: <strong>{formatBRL(doc.totalCents)}</strong> · Sinal:{' '}
              <strong>{formatBRL(doc.sinalCents)}</strong>
            </p>
            <p className="text-[0.65rem] text-[#526082] tabular-nums">
              Saldo: <strong>{formatBRL(doc.saldoCents)}</strong> · Caução:{' '}
              <strong>{formatBRL(doc.caucaoCents)}</strong>
            </p>
          </div>

          <div className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] px-3 py-2 min-w-0">
            <p className="text-[0.62rem] font-bold tracking-[0.04em] uppercase text-[#163BB8]">
              Situação e Instrumento
            </p>
            <p className="text-[0.68rem] text-[#0E1A3B] mt-0.5 break-words">
              Situação: <strong>{statusLabel}</strong>
            </p>
            <p className="text-[0.65rem] text-[#526082] break-words tabular-nums">
              {doc.clausulas.length} cláusulas · {doc.anexos.length} anexos
              {doc.codigoVerificacao ? ` · ${doc.codigoVerificacao}` : ''}
            </p>
          </div>
        </div>

        <p className="text-[0.71rem] text-[#2E3D66] leading-[1.5] border-b border-[#E5E9F5] pb-2.5 break-words">
          {doc.introducao}
        </p>

        <div>
          {firstPageClauses.map((clause) => (
            <ClauseSection key={clause.numero} clause={clause} />
          ))}
        </div>

        <PageFooter
          pageNumber={1}
          totalPages={totalPages}
          verificationCode={doc.codigoVerificacao}
        />
      </article>

      {/* Páginas intermediárias de cláusulas */}
      {middlePagesClauses.map((pageClauses, idx) => {
        const pageNumber = idx + 2;
        const firstNum = pageClauses[0]?.numero ?? 1;
        const lastNum = pageClauses[pageClauses.length - 1]?.numero ?? firstNum;

        return (
          <article
            key={`page-${pageNumber}`}
            className="bg-white rounded-xl border border-[#E5E2F2] shadow-sm p-5 sm:p-7 space-y-3 text-[0.74rem] text-[#0E1A3B] ld-print-page"
          >
            <header className="flex items-center justify-between gap-4 border-b border-[#DCE3F2] pb-2 text-[0.68rem] text-[#526082]">
              <span className="font-bold text-[#0E1A3B] min-w-0 break-words">
                Contrato {doc.numero} — Cláusulas {firstNum} a {lastNum}
              </span>
              <span className="shrink-0 text-right ld-print-text-right break-words max-w-[16rem]">
                {doc.clienteNome}
              </span>
            </header>

            <div>
              {pageClauses.map((clause) => (
                <ClauseSection key={clause.numero} clause={clause} />
              ))}
            </div>

            <PageFooter
              pageNumber={pageNumber}
              totalPages={totalPages}
              verificationCode={doc.codigoVerificacao}
            />
          </article>
        );
      })}

      {/* Página final: Anexos A–D + Assinaturas + Selo SHA-256 */}
      <article className="bg-white rounded-xl border border-[#E5E2F2] shadow-sm p-5 sm:p-7 space-y-3.5 text-[0.73rem] text-[#0E1A3B] ld-print-page">
        <header className="flex items-start justify-between gap-4 border-b border-[#DCE3F2] pb-2 text-[0.68rem] text-[#526082]">
          <span className="font-bold text-[#0E1A3B] min-w-0">
            Anexos A–D e Assinaturas · {doc.numero}
          </span>
          <span className="shrink-0 text-right ld-print-text-right italic max-w-[18rem]">
            {CONTRACT_LEGAL_WARNING}
          </span>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 ld-print-grid-2 gap-2.5 ld-print-keep">
          {doc.anexos.map((anexo) => {
            const visibleLines = anexo.linhas.slice(0, ANNEX_MAX_LINES);
            const remainingCount = anexo.linhas.length - visibleLines.length;

            return (
              <div
                key={anexo.codigo}
                className="rounded-lg border border-[#DCE3F2] bg-[#F8FAFE] p-2.5 min-w-0 ld-print-keep"
              >
                <p className="font-bold text-[0.71rem] text-[#163BB8] leading-snug break-words">
                  ANEXO {anexo.codigo} — {anexo.titulo}
                </p>
                <p className="text-[0.64rem] text-[#526082] mt-0.5 mb-1.5 leading-snug break-words">
                  {anexo.resumo}
                </p>
                <ul className="space-y-1 text-[0.64rem] text-[#2B3350] leading-[1.36]">
                  {visibleLines.map((rawLine, idx) => {
                    const cleanLine = stripLeadingBullet(rawLine);
                    return (
                      <li key={idx} className="flex items-start gap-1.5 min-w-0">
                        <span className="text-[#163BB8] shrink-0" aria-hidden="true">
                          •
                        </span>
                        <span className="min-w-0 break-words">{cleanLine}</span>
                      </li>
                    );
                  })}
                </ul>
                {remainingCount > 0 && (
                  <p className="text-[0.62rem] text-[#526082] italic mt-1">
                    + {remainingCount} item(ns) adicional(is) vinculado(s) a este anexo.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Bloco de assinaturas */}
        <div className="pt-2 border-t border-[#CED8EC] grid grid-cols-2 print:grid-cols-2 ld-print-grid-2 gap-6 text-center ld-print-keep">
          <div className="min-w-0">
            {doc.assinaturaEmpresaDataUrl ? (
              <img
                src={doc.assinaturaEmpresaDataUrl}
                alt="Assinatura Locadora"
                className="h-12 mx-auto object-contain"
              />
            ) : (
              <div className="h-12" />
            )}
            <div className="border-t border-[#0E1A3B] pt-1 font-bold text-[0.7rem] break-words">
              {doc.assinaturaEmpresaNome || companyDisplayName}
            </div>
            <p className="text-[0.62rem] text-[#526082] tracking-wide">LOCADORA</p>
          </div>

          <div className="min-w-0">
            {doc.assinaturaClienteDataUrl ? (
              <img
                src={doc.assinaturaClienteDataUrl}
                alt="Assinatura Locatário"
                className="h-12 mx-auto object-contain"
              />
            ) : (
              <div className="h-12" />
            )}
            <div className="border-t border-[#0E1A3B] pt-1 font-bold text-[0.7rem] break-words">
              {doc.assinaturaClienteNome || doc.clienteNome}
            </div>
            <p className="text-[0.62rem] text-[#526082] tracking-wide">LOCATÁRIO(A)</p>
          </div>
        </div>

        {(doc.testemunha1 || doc.testemunha2) && (
          <div className="grid grid-cols-2 print:grid-cols-2 ld-print-grid-2 gap-6 text-[0.64rem] text-[#526082] pt-0.5 ld-print-keep">
            <p className="break-words">Testemunha 1: {doc.testemunha1 || '____________________'}</p>
            <p className="break-words">Testemunha 2: {doc.testemunha2 || '____________________'}</p>
          </div>
        )}

        {doc.hashSha256 && (
          <div className="rounded-lg border border-[#DCE3F2] bg-[#F1F5FC] p-2.5 text-[0.63rem] text-[#2E3D66] font-mono break-all ld-print-keep">
            Assinatura eletrônica simples · Verificação: <strong>{doc.codigoVerificacao}</strong> · SHA-256:{' '}
            {doc.hashSha256}
          </div>
        )}

        {printFooter.trim() && (
          <p className="text-center text-[0.64rem] text-[#526082] whitespace-pre-line break-words">
            {printFooter}
          </p>
        )}

        <PageFooter
          pageNumber={totalPages}
          totalPages={totalPages}
          verificationCode={doc.codigoVerificacao}
        />
      </article>
    </>
  );
};
