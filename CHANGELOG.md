# Changelog — LocaDecora Er. Jr

Este arquivo registra o histórico público do **LocaDecora Er. Jr** a partir do recomeço limpo do produto.

## [1.0.0] — 2026-12-27 (Versão Inicial Oficial — LocaDecora Er. Jr)

### Adicionado e Preparado
- **Identidade de produto LocaDecora Er. Jr:** marca, janela, login, ajuda, documentos, ícone e instaladores (`LocaDecora-Setup-*.exe` e `locadecora_*_amd64.deb`) configurados para qualquer empresa de locação de decoração e festas.
- **Persistência local independente:** banco SQLite e armazenamento local isolados em `userData/LocaDecora`, com suporte a backup/restauração em `.zip` e esquema `APP_SCHEMA_VERSION = 3`.
- **Logo personalizada da empresa:** envio de imagem PNG/JPG (redimensionada até 600 px / ~300 KB) exibida em orçamentos, contratos, recibos, checklists e vitrine, mantendo a marca do produto nas telas internas.
- **Módulos completos de gestão:** estoque e kits, clientes (com consulta opcional de CEP via ViaCEP), orçamentos, contratos (modelos de partida com aviso jurídico), agenda drag-and-drop, checklists, financeiro com fechamento mensal, PDV, salão 2D, assistente offline, central de ajuda (`F1`) com Modo Treinamento e atendimento WhatsApp (`wa.me` ou API Oficial Meta opcional).
- **Licença e documentação pública (rascunhos legais):** `LICENSE` (MIT), `THIRD_PARTY_LICENSES.md` (268 dependências de produção auditadas), `docs/TERMOS_DE_USO.md`, `docs/POLITICA_DE_PRIVACIDADE.md`, `SECURITY.md`, aba **Configurações → Sobre**, `README.md`, `docs/PARA_DESENVOLVEDORES.md`, `docs/GUIA_DO_NOVO_CLIENTE.md` e `docs/COMO_PUBLICAR_UMA_VERSAO.md` com suporte a `SHA256SUMS.txt`.
- **Segurança e qualidade:** validação uniforme de remetente IPC no Electron, cofre nativo `safeStorage` para token privado de atualização, proteção anti-CSRF (`X-LD-CSRF-Token`) e cookie `HttpOnly` (`ld_session`) nas rotas internas de WhatsApp, fontes `@fontsource/*` embutidas 100% offline e suíte automatizada Vitest.

## [1.0.1] — 2026-12-27
### Melhorias e Correções
- **Limpeza de demonstração aprimorada:** a rotina "Começar do Zero" agora limpa 100% dos dados fictícios, incluindo saldos bancários iniciais (zerando contas), fornecedores de exemplo, locais de eventos, veículos de frota, locais de depósito e rotinas diárias da operação.
- **Resiliência e estabilidade:** correções e refinamentos em testes unitários e sincronização de dados persistentes.

## [1.0.2] — 2026-12-28
### Melhorias e Segurança
- **Encerramento limpo em segundo plano:** ajuste no processo principal do Electron para garantir que o aplicativo encerre todos os processos em background ao fechar a janela, evitando travamentos de inicialização posterior.
- **Barra lateral recolhível:** suporte a modo recolhido/minimizado com ícones centralizados, tooltips, badges compactos e estado salvo localmente.
- **Endurecimento de segurança e confiabilidade:** proteção anti-CSRF estrita nas rotas internas do WhatsApp, comparação segura em UTF-8, validação de integridade SHA-256 para anexos de contrato em backups `.zip`, confinamento de pastas de backup e restrição de downloads de atualização aos domínios oficiais HTTPS do GitHub.
- **Sincronização de versão e testes:** versão corrigida para `1.0.2` com `package.json`, `RELEASE_NOTES.md`, `SECURITY.md` e testes automatizados alinhados.

## [1.0.3] — 2026-12-28
### Melhorias e Aprimoramentos de Impressão e Locação
- **Impressão padronizada e unificada:** padronização da impressão de etiquetas patrimoniais em grade A4, resumo de operação diária, romaneios de saída e termos de devolução com cabeçalho institucional e logo corporativa.
- **Recibo de pagamento flexível:** novo recibo de pagamento em formato térmico (80mm), folha A4 e envio direto com texto formatado para o WhatsApp do cliente.
- **Modo econômico e envio por WhatsApp no orçamento:** opção de impressão limpa em P&B (modo econômico) na prévia de orçamentos, toolbar responsiva e botão direto de envio via `wa.me`.
- **Sincronização corporativa nos impressos:** inserção automática da logo, cabeçalho e rodapé customizados em relatórios, agenda, checklists, logística, compras e fidelização.
- **Testes automatizados e alinhamento de versão:** atualização dos testes de versão em `legalAndAbout.test.ts` e `publicDocs.test.ts` para v1.0.3.

## [1.0.4] — 2026-12-29
### Melhorias em Orçamentos e Compartilhamento
- **Orçamento com múltiplos produtos:** criação rápida de orçamentos agora permite adicionar e remover vários produtos/kits com quantidades e subtotais individuais no mesmo orçamento.
- **Cópia e compartilhamento completos da proposta:** o botão **Copiar** (assim como **WhatsApp** e **E-mail**) agora inclui cabeçalho, dados do evento, todos os itens (respeitando *Valor por item*), resumo financeiro, opções **Básico / Completo / Premium**, condições de cancelamento, observações, **Pix copia e cola** e rodapé de impressão, além de fallback de cópia para ambientes com API de área de transferência restrita e feedback visual (**Copiado!**).
- **Testes automatizados e alinhamento de versão:** atualização da versão para `1.0.4` em `package.json`, `RELEASE_NOTES.md`, `SECURITY.md`, `legalAndAbout.test.ts` e `publicDocs.test.ts`, com testes cobrindo o texto completo de compartilhamento do orçamento.
