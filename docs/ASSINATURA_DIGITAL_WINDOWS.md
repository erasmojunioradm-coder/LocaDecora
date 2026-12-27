# Assinatura Digital do Instalador no Windows (Opcional)

O **LocaDecora Er. Jr** é compilado normalmente **sem certificado digital pago** (sem custo e sem travar o build no GitHub Actions). Quando o mantenedor desejar eliminar o rótulo *"Editor desconhecido"* e exibir um publicador verificado no Windows, basta cadastrar os segredos correspondentes no GitHub.

---

## O que muda para quem instala?

- **Sem certificado:** o Windows mostra a tela *"O Windows protegeu o computador"* com *"Editor desconhecido"*. O usuário precisa clicar em *Mais informações → Executar assim mesmo* (depois de conferir o hash em `SHA256SUMS.txt`).
- **Com certificado digital:** o instalador exibe o **nome do publicador verificado**.
- **Sobre reputação (SmartScreen):** mesmo com certificado padrão pago, o Windows pode exibir aviso inicial até o instalador acumular downloads sem reclamações. Certificados **EV** ou **Azure Artifact Signing** tendem a ganhar reputação mais rapidamente.

---

## Opções comuns (empresas no Brasil com CNPJ)

| Opção | Custo aproximado | Aceita empresa do Brasil? | Documentos exigidos | Como funciona |
| :--- | :--- | :--- | :--- | :--- |
| **Azure Artifact Signing** *(antigo Trusted Signing, Microsoft)* | **US$ 9,99/mês** no plano Basic *(até 5.000 assinaturas/mês; conta Azure paga)* | **Sim** (empresas/CNPJ verificadas; regiões *Brazil South/Southeast* disponíveis) | CNPJ ativo, contrato social, comprovante de endereço e validação de identidade | Chave protegida em nuvem (HSM) da Microsoft, sem token USB físico |
| **Certificado tradicional OV ou EV** *(DigiCert, Sectigo, SSL.com, etc.)* | **US$ 200 a US$ 600+ / ano** *(mais envio de token físico no EV)* | **Sim** | CNPJ, documentos societários, telefone comercial verificável e validação | Arquivo `.pfx` (OV legado) ou token USB / HSM em nuvem |

---

## Como ativar no workflow (sem mexer no código)

A assinatura já está prevista e desativada por padrão em `.github/workflows/build.yml`. Quando contratar um certificado:

1. Abra o repositório no GitHub → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
2. Para certificado `.pfx` em base64, cadastre:
   - `CSC_LINK` *(conteúdo do certificado em base64)*
   - `CSC_KEY_PASSWORD` *(senha do certificado)*
3. Ou, para **Azure Artifact Signing**, cadastre:
   - `AZURE_CLIENT_ID`
   - `AZURE_TENANT_ID`
   - `AZURE_CLIENT_SECRET`
4. Na próxima release, o GitHub Actions assinará o `.exe` automaticamente. Sem esses segredos, o build continua gerando o instalador normalmente sem assinatura.
