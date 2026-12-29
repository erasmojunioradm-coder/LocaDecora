import React from 'react';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import type { CompanyInfo } from '../acesso/types';
import { CONTRACT_LEGAL_WARNING } from './defaults';
import type { RentalContractDocument } from './types';

export interface ContractA4PagesProps {
  doc: RentalContractDocument;
  company: CompanyInfo;
  printHeader: string;
  printFooter: string;
}

export const ContractA4Pages: React.FC<ContractA4PagesProps> = ({
  doc,
  company,
  printHeader,
  printFooter,
}) => {
  const totalPages = 3;
  const companyDisplayName = resolveCompanyDisplayName(company.nomeFantasia);
  const safeLogoUrl = getSafeCompanyLogoUrl(company.logoDataUrl);

  return (
    <>
      {/* Página 1 */}
      <article className="bg-white rounded-xl border border-[#E5E2F2] shadow-sm p-5 sm:p-7 space-y-3 text-[0.76rem] text-[#0E1A3B] leading-relaxed ld-print-page">
        <header className="flex flex-wrap items-start justify-between border-b-2 border-[#163BB8] pb-3 gap-4">
          <div className="flex items-start gap-3">
            {safeLogoUrl && (
              <img
                src={safeLogoUrl}
                alt={companyDisplayName}
                className="h-12 max-w-[140px] object-contain shrink-0"
              />
            )}
            <div>
              <p className="font-serif text-[1.4rem] font-bold text-[#0E1A3B] leading-none">
                {companyDisplayName}
              </p>
              {(company.razaoSocial || company.documento) && (
                <p className="text-[0.68rem] text-[#526082] mt-1">
                  {[company.razaoSocial, company.documento].filter(Boolean).join(' · ')}
                </p>
              )}
              {printHeader.trim() && (
                <p className="text-[0.68rem] text-[#163BB8] font-semibold mt-0.5 whitespace-pre-line">
                  {printHeader}
                </p>
              )}
            </div>
          </div>
          <div className="text-left sm:text-right">
            <p className="font-bold text-[0.85rem] text-[#163BB8]">{doc.numero}</p>
            <p className="text-[0.68rem] text-[#526082]">
              Locação {doc.rentalNumero} · Versão {doc.versao} · Modelo: {doc.templateNome}
            </p>
          </div>
        </header>

        <p className="text-[0.74rem] text-[#2E3D66] italic">{doc.introducao}</p>

        <div className="space-y-2">
          {doc.clausulas.slice(0, 6).map((c) => (
            <section key={c.numero}>
              <h4 className="font-bold text-[#0E1A3B]">
                CLÁUSULA {c.numero} — {c.titulo.toUpperCase()}
              </h4>
              <p className="text-[#3A3856]">{c.texto}</p>
            </section>
          ))}
        </div>

        <footer className="pt-3 mt-4 border-t border-[#DCE3F2] flex flex-wrap items-center justify-between gap-2 text-[0.66rem] text-[#526082]">
          <span>Rubrica Locador: ________ · Rubrica Locatário: ________</span>
          <span>
            Página 1 de {totalPages} {doc.codigoVerificacao ? `· Verif.: ${doc.codigoVerificacao}` : ''}
          </span>
        </footer>
      </article>

      {/* Página 2 */}
      <article className="bg-white rounded-xl border border-[#E5E2F2] shadow-sm p-5 sm:p-7 space-y-3 text-[0.76rem] text-[#0E1A3B] leading-relaxed ld-print-page">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3F2] pb-2 text-[0.7rem] text-[#526082]">
          <span className="font-bold text-[#0E1A3B]">
            Contrato {doc.numero} — Cláusulas 7 a {doc.clausulas.length}
          </span>
          <span>{doc.clienteNome}</span>
        </header>

        <div className="space-y-2">
          {doc.clausulas.slice(6).map((c) => (
            <section key={c.numero}>
              <h4 className="font-bold text-[#0E1A3B]">
                CLÁUSULA {c.numero} — {c.titulo.toUpperCase()}
              </h4>
              <p className="text-[#3A3856]">{c.texto}</p>
            </section>
          ))}
        </div>

        <footer className="pt-3 mt-4 border-t border-[#DCE3F2] flex flex-wrap items-center justify-between gap-2 text-[0.66rem] text-[#526082]">
          <span>Rubrica Locador: ________ · Rubrica Locatário: ________</span>
          <span>
            Página 2 de {totalPages} {doc.codigoVerificacao ? `· Verif.: ${doc.codigoVerificacao}` : ''}
          </span>
        </footer>
      </article>

      {/* Página 3: Anexos A–D + Assinaturas */}
      <article className="bg-white rounded-xl border border-[#E5E2F2] shadow-sm p-5 sm:p-7 space-y-4 text-[0.74rem] text-[#0E1A3B] ld-print-page">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3F2] pb-2 text-[0.7rem] text-[#526082]">
          <span className="font-bold text-[#0E1A3B]">Anexos A–D e Assinaturas · {doc.numero}</span>
          <span>{CONTRACT_LEGAL_WARNING}</span>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3 ld-print-keep">
          {doc.anexos.map((anexo) => (
            <div key={anexo.codigo} className="rounded-lg border border-[#DCE3F2] bg-[#F5F8FE] p-3 ld-print-keep">
              <p className="font-bold text-[#163BB8]">
                ANEXO {anexo.codigo} — {anexo.titulo}
              </p>
              <p className="text-[0.67rem] text-[#526082] mb-1.5">{anexo.resumo}</p>
              <ul className="space-y-0.5 text-[0.67rem] text-[#3A3856]">
                {anexo.linhas.slice(0, 6).map((l, idx) => (
                  <li key={idx}>• {l}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bloco de assinaturas */}
        <div className="pt-3 border-t border-[#CED8EC] grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-6 text-center ld-print-keep">
          <div>
            {doc.assinaturaEmpresaDataUrl ? (
              <img
                src={doc.assinaturaEmpresaDataUrl}
                alt="Assinatura Locadora"
                className="h-14 mx-auto object-contain"
              />
            ) : (
              <div className="h-14" />
            )}
            <div className="border-t border-[#0E1A3B] pt-1 font-bold text-[0.72rem]">
              {doc.assinaturaEmpresaNome || companyDisplayName}
            </div>
            <p className="text-[0.64rem] text-[#526082]">LOCADORA</p>
          </div>

          <div>
            {doc.assinaturaClienteDataUrl ? (
              <img
                src={doc.assinaturaClienteDataUrl}
                alt="Assinatura Locatário"
                className="h-14 mx-auto object-contain"
              />
            ) : (
              <div className="h-14" />
            )}
            <div className="border-t border-[#0E1A3B] pt-1 font-bold text-[0.72rem]">
              {doc.assinaturaClienteNome || doc.clienteNome}
            </div>
            <p className="text-[0.64rem] text-[#526082]">LOCATÁRIO(A)</p>
          </div>
        </div>

        {(doc.testemunha1 || doc.testemunha2) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-6 text-[0.66rem] text-[#526082] pt-1">
            <p>Testemunha 1: {doc.testemunha1 || '________________'}</p>
            <p>Testemunha 2: {doc.testemunha2 || '________________'}</p>
          </div>
        )}

        {doc.hashSha256 && (
          <div className="rounded-lg bg-[#F1F5FC] p-2.5 text-[0.64rem] text-[#2E3D66] font-mono break-all">
            Assinatura eletrônica simples · Verificação: <strong>{doc.codigoVerificacao}</strong> · SHA-256: {doc.hashSha256}
          </div>
        )}

        {printFooter.trim() && (
          <p className="text-center text-[0.66rem] text-[#526082] whitespace-pre-line">
            {printFooter}
          </p>
        )}

        <footer className="pt-2 border-t border-[#DCE3F2] flex flex-wrap items-center justify-between gap-2 text-[0.66rem] text-[#526082]">
          <span>Rubrica Locador: ________ · Rubrica Locatário: ________</span>
          <span>Página 3 de {totalPages}</span>
        </footer>
      </article>
    </>
  );
};
