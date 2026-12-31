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

## [1.0.5] — 2026-12-29
### Correções, Segurança de Uso e Melhorias Operacionais
- **Encerramento completo do aplicativo desktop:** correções no ciclo de vida e trava de instância única do Electron (`electron/main.ts` e `electron/sqliteBridge.ts`) para garantir fechamento total dos processos em segundo plano, checkpoint seguro do SQLite e reabertura normal sem precisar encerrar serviços manualmente.
- **Cadastro de produtos protegido contra fechamento acidental:** a janela de **Novo produto** agora não fecha mais por cliques acidentais fora do modal ou ao pressionar **Esc**; também foi adicionada verificação de clique real no fundo para modais do sistema.
- **Confirmação antes de excluir em todo o sistema:** novo diálogo global (**Não, cancelar** / **Sim, excluir**) integrado às ações de exclusão e remoção de produtos, categorias, fotos, kits, clientes, usuários, backups, frota, checklists, cenários, simulações, itens de orçamento, locação, PDV, compras, WhatsApp, vitrine e layout do salão.
- **Aba "Pedidos locados" em Locação (Contrato):** renomeação da aba **Na rua** para **Pedidos locados**, da etiqueta de status para **Locado** e do botão de saída para **Liberar saída (Locado)**.
- **Etapas do dia sem alarmes falsos:** o contador do menu e da aba agora considera apenas etapas com pendências reais (sumindo quando não há movimento), etapas vazias ficam ocultas por padrão com botão **Mostrar roteiro completo (11)** e atrasos só são sinalizados quando existe demanda real na etapa.
- **Ajustes de Dependabot e overrides npm:** configuração atualizada em `package.json` (`overrides` para `semver` e `minimatch`) e `.github/dependabot.yml` para evitar conflitos nas atualizações agrupadas de segurança sem quebrar o build do Electron.
- **Testes automatizados e alinhamento de versão:** versão sincronizada para `1.0.5` em `package.json`, `RELEASE_NOTES.md`, `SECURITY.md`, `legalAndAbout.test.ts` e `publicDocs.test.ts`, com novos testes cobrindo confirmação global de exclusão e cálculo real de pendências em **Etapas do dia**.

## [1.0.6] — 2026-12-29
### Melhorias em Impressão, Geração de PDF, Relatórios e Contratos A4
- **Exportação direta de PDF no navegador (`printDocument.ts`):** suporte completo a geração e download direto de arquivos `.pdf` via navegador (captura multi-página com `html-to-image` + `jsPDF`) para visualizações ativas e documentos HTML autocontidos, sem depender exclusivamente do diálogo de impressão ou do app desktop.
- **Relatórios e Decisões imprimíveis (`ReportsView.tsx` e `index.css`):** layout dedicado para impressão e captura em PDF (`a4-landscape`) com cabeçalho corporativo completo, logo segura, gráficos/barras visíveis sem sobreposição, tabelas expandidas sem truncamento e ocultação de banners e painéis auxiliares.
- **Contratos A4 reorganizados (`ContractA4Pages.tsx`):** redistribuição dinâmica e equilibrada das páginas A4 (Página 1 com quadro resumo estruturado em 4 blocos + introdução + primeiras cláusulas; páginas intermediárias por limite de peso e quantidade sem órfãs; página final com Anexos A–D sem marcadores duplicados, assinaturas, selo SHA-256 e margens internas corrigidas para PDF).
- **Padronização dos demais impressos do sistema:** folha executiva financeira (`FinanceGoalsAndAgingTab` + `financeAdvancedEngine.ts`) com logo, cabeçalho/rodapé e botões **Baixar PDF** / **Imprimir**; ajustes de quebra e largura em recibos térmicos 80mm e A4, etiquetas patrimoniais (3 colunas), romaneios, termos de devolução, agenda e resumo do dia na operação.
- **Testes automatizados e alinhamento de versão:** versão sincronizada para `1.0.6` em `package.json`, `RELEASE_NOTES.md`, `SECURITY.md`, `legalAndAbout.test.ts` e `publicDocs.test.ts`, com cobertura para geração de PDF, folha executiva financeira e renderização das páginas A4 de contratos.

## [1.0.7] — 2026-12-30
### Patrimônio, Navegação, Impressão Econômica e Vitrine Online
- **Evolução do módulo Patrimônio e integração global:** ampliação das rotinas patrimoniais e auditoria completa de integração com **Limpar dados de demonstração**, **Consulta rápida**, **Ajuda**, **Assistente Offline** e painel principal.
- **Menu lateral com acordeão inteligente:** seções recolhíveis para reduzir rolagem na barra lateral, com títulos de grupo maiores e mais destacados para melhor legibilidade.
- **Impressão e PDF 100% fundo branco (economia de tinta):** refatoração global de `@media print` e documentos HTML imprimíveis em todos os módulos, removendo fundos coloridos/zebrados, evitando textos cortados e garantindo `white-space: nowrap` em valores/datas/códigos e `break-inside: avoid` em cards e linhas.
- **Vitrine Site / Catálogo Online e Orçamentos:** busca, filtros, ações em lote e checklist de qualidade no Editor da Vitrine; filtro por data do evento no topo do catálogo; código `VIT-PED:` e leitor de mensagem do WhatsApp para importar pedidos diretamente em **Orçamentos**; upload de banner próprio, cores da marca, região atendida, depoimentos NPS anonimizados (nota >= 9, compatível com LGPD) e **Catálogo em PDF** imprimível.
- **Correção no download direto de PDF no navegador (`printDocument.ts`):** adição de limites de tempo em `requestAnimationFrame`, fontes e captura `html-to-image`, preparação/otimização automática de imagens e exibição de **"Sem foto"** no catálogo em PDF para impedir que o botão fique travado em **"Gerando..."**.
- **Limpeza de demonstração revisada (`demoCleanup.ts`):** remoção de URL fictícia (`https://sua-vitrine.example`) e de carrinho/origem temporários residuais da Vitrine, preservando banner próprio, cores da marca, área atendida, orçamentos importados e avaliações NPS reais.
- **Testes automatizados e alinhamento de versão:** versão sincronizada para `1.0.7` em `package.json`, `RELEASE_NOTES.md`, `SECURITY.md`, `legalAndAbout.test.ts` e `publicDocs.test.ts`.

