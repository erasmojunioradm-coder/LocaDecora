# Notas da Versão — LocaDecora Er. Jr v1.0.5

> **Versão atual v1.0.5:** atualização sincronizada do **LocaDecora Er. Jr**, gratuito e licenciado sob **MIT** (fornecido *"no estado em que está"*, sem garantia).

## Novidades da v1.0.5
- **Encerramento limpo no computador:** o aplicativo agora fecha por completo ao encerrar a janela, sem ficar travado em segundo plano impedindo a reabertura.
- **Janela de Novo produto protegida:** o formulário não fecha mais sozinho ao clicar acidentalmente fora ou pressionar **Esc**.
- **Confirmação antes de excluir:** todas as ações de exclusão e remoção no sistema agora perguntam antes com os botões **Não, cancelar** e **Sim, excluir**.
- **Pedidos locados em Locação (Contrato):** a aba **Na rua** passou a se chamar **Pedidos locados** (com status **Locado** e botão **Liberar saída (Locado)**).
- **Etapas do dia mais limpas:** contador real no menu e na aba (some quando não há movimento), etapas vazias ocultas por padrão com botão **Mostrar roteiro completo (11)** e aviso de atraso apenas quando há pendência real.
- **Alinhamento de versão, Dependabot e testes:** `package.json`, `.github/dependabot.yml`, `CHANGELOG.md`, `SECURITY.md` e testes automatizados sincronizados na versão `1.0.5`.

## O que está incluído
- **Gestão local completa:** acervo e kits com disponibilidade por data, clientes, orçamentos, contratos com modelos de partida, agenda, checklists, financeiro, PDV, salão 2D, vitrine e assistente offline.
- **Logo da própria empresa:** envie sua logo PNG/JPG em **Administração** para exibir em orçamentos, contratos, recibos, checklists e vitrine, incluída automaticamente nos backups `.zip`.
- **Privacidade e funcionamento offline:** dados salvos localmente em `userData/LocaDecora` (SQLite/IndexedDB), fontes embutidas para uso offline, **Central de Ajuda (`F1`)** e **Modo Treinamento** isolado.
- **WhatsApp flexível:** funciona imediatamente com links oficiais `wa.me` ou com API Oficial da Meta (opcional, via variáveis de ambiente no servidor).
- **Integridade do instalador:** acompanhe o arquivo **`SHA256SUMS.txt`** da release para conferir o código SHA-256 antes de instalar no Windows ou Linux.
- **Licença e avisos legais:** consulte `LICENSE`, `THIRD_PARTY_LICENSES.md`, `docs/TERMOS_DE_USO.md`, `docs/POLITICA_DE_PRIVACIDADE.md`, `SECURITY.md` e a aba **Configurações → Sobre**.
