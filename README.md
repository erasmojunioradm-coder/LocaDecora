# LocaDecora Er. Jr

Sistema **gratuito e de código aberto** de gestão local para empresas de **locação de decoração, mobiliário e artigos para festas**.

Organize acervo, clientes, orçamentos, contratos, entregas, devoluções, financeiro e atendimento em um só lugar — com os dados salvos **no computador da própria empresa**, sem mensalidade e sem envio automático de informações para servidores externos.

> **Aviso:** Este software é gratuito e fornecido **"no estado em que está" (*as is*)**, **sem garantia** de qualquer natureza e sem obrigação formal de suporte. Consulte os [Termos de Uso](docs/TERMOS_DE_USO.md) e a [licença MIT](LICENSE).

---

## Para quem serve

- Acervos e lojas de locação de móveis, louças, toalhas, painéis e kits temáticos;
- Decoradores e empresas de eventos que trabalham com **retirada no depósito** ou **entrega e montagem**;
- Equipes que precisam de **valor único por evento** (sem cobrança confusa por diária), controle de disponibilidade por data, contratos, checklists e financeiro organizados localmente.

---

## Principais recursos

- **Catálogo, kits e estoque** com disponibilidade real por período e gestão de avarias/higienização;
- **Clientes, orçamentos e funil comercial** com geração de proposta e impressão profissional;
- **Contratos com modelos editáveis** (modelos de partida para revisão jurídica), anexos e código de verificação;
- **Logística, agenda e checklists** de saída e retorno, com logo da própria empresa nos documentos;
- **Financeiro e PDV** com contas a receber/pagar, caução, caixa, recibos e fechamento mensal;
- **Vitrine e atendimento WhatsApp** (links oficiais `wa.me` gratuitos ou API Oficial da Meta opcional);
- **Backup e restauração em `.zip`**, atualização via GitHub Releases e **Central de Ajuda offline (`F1`)** com Modo Treinamento;
- **100% local e offline-first:** fontes embutidas e dados gravados no diretório local do aplicativo (`userData/LocaDecora`).

---

## Capturas de tela

> **Em breve:** nesta seção serão adicionadas capturas de tela limpas (apenas com **dados fictícios** de demonstração, nunca dados reais de clientes ou empresas).
>
> - *Painel inicial e agenda de eventos*
> - *Orçamento e contrato com logo da empresa*
> - *Controle de estoque, kits e checklists*

---

## Como baixar e instalar

> Baixe sempre a versão mais recente na página oficial de [**Releases**](https://github.com/erasmojunioradm-coder/LocaDecora/releases).

1. Na página de **Releases**, baixe o instalador da sua plataforma:
   - **Windows (64 bits):** `LocaDecora-Setup-<versao>.exe`
   - **Linux (Ubuntu / Pop!_OS / Debian):** `locadecora_<versao>_amd64.deb`
   - **Arquivo de conferência:** `SHA256SUMS.txt` (opcional, recomendado para verificar a integridade do arquivo baixado)
2. Siga o passo a passo completo em [**Guia do Novo Cliente**](docs/GUIA_DO_NOVO_CLIENTE.md) — inclui explicação sobre o aviso *"editor desconhecido"* do Windows, verificação de **SHA-256**, primeiro acesso, primeiro produto, primeira locação e backups.

---

## Como pedir ajuda ou relatar um erro

- **Dúvidas de uso e erros comuns:** abra uma *Issue* no repositório público oficial informando a versão exibida em **Configurações → Sobre**, o sistema operacional e os passos para reproduzir (sem enviar dados reais de clientes, CPF/CNPJ, telefones ou arquivos de backup).
- **Falhas de segurança:** **não** abra uma *Issue* pública. Siga as instruções privadas em [`SECURITY.md`](SECURITY.md).

---

## Documentação

### Para empresas e usuários
- [Guia do Novo Cliente](docs/GUIA_DO_NOVO_CLIENTE.md) — instalação, SHA-256, primeiro uso, locação e backup
- [Como ligar a API Oficial do WhatsApp (opcional)](docs/COMO_LIGAR_WHATSAPP_API.md)

### Para desenvolvedores e mantenedores
- [Guia para Desenvolvedores](docs/PARA_DESENVOLVEDORES.md) — arquitetura, scripts, testes e build
- [Como publicar uma versão](docs/COMO_PUBLICAR_UMA_VERSAO.md) — releases e `SHA256SUMS.txt`
- [Assinatura digital no Windows (opcional)](docs/ASSINATURA_DIGITAL_WINDOWS.md)

### Licença, privacidade e avisos legais
- [LICENSE (MIT)](LICENSE)
- [Licenças de Terceiros (`THIRD_PARTY_LICENSES.md`)](THIRD_PARTY_LICENSES.md)
- [Termos de Uso (rascunho)](docs/TERMOS_DE_USO.md)
- [Política de Privacidade (rascunho)](docs/POLITICA_DE_PRIVACIDADE.md)
- [Política de Segurança (`SECURITY.md`)](SECURITY.md)

---

## Licença

Distribuído sob a licença **[MIT](LICENSE)** (`Copyright © 2026 LocaDecora Er. Jr`).  
Os textos de Termos de Uso, Política de Privacidade e Segurança são **rascunhos informativos** e **não constituem aconselhamento jurídico**.
