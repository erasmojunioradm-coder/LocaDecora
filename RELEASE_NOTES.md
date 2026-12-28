# Notas da Versão — LocaDecora Er. Jr v1.0.2

> **Versão atual v1.0.2:** atualização sincronizada do **LocaDecora Er. Jr**, gratuito e licenciado sob **MIT** (fornecido *"no estado em que está"*, sem garantia).

## Novidades da v1.0.2
- **Barra lateral recolhível:** alterne entre o modo expandido e minimizado com ícones centralizados, badges compactos, tooltips e preferência salva localmente.
- **Encerramento limpo em segundo plano:** fechamento completo dos processos em background no Electron ao encerrar a janela.
- **Segurança e integridade reforçadas:** proteção anti-CSRF estrita nas rotas internas, verificação de hash SHA-256 dos anexos de contrato ao restaurar backups `.zip`, validação de pastas autorizadas para backup e restrição de downloads de atualização aos domínios oficiais HTTPS do GitHub.
- **Limpeza de demonstração completa (desde a v1.0.1):** a rotina "Começar do Zero" remove integralmente os dados fictícios de exemplo.

## O que está incluído
- **Gestão local completa:** acervo e kits com disponibilidade por data, clientes (com busca opcional de CEP via ViaCEP), orçamentos, contratos com modelos de partida, agenda, checklists, financeiro com fechamento mensal, PDV, layout de salão 2D, vitrine e assistente offline.
- **Logo da própria empresa:** envie sua logo PNG/JPG em **Administração** para exibir em orçamentos, contratos, recibos, checklists e vitrine, incluída automaticamente nos backups `.zip`.
- **Privacidade e funcionamento offline:** dados salvos localmente em `userData/LocaDecora` (SQLite/IndexedDB), fontes embutidas para uso offline, **Central de Ajuda (`F1`)** e **Modo Treinamento** isolado.
- **WhatsApp flexível:** funciona imediatamente com links oficiais `wa.me` ou com API Oficial da Meta (opcional, via variáveis de ambiente no servidor).
- **Integridade do instalador:** acompanhe o arquivo **`SHA256SUMS.txt`** da release para conferir o código SHA-256 antes de instalar no Windows ou Linux.
- **Licença e avisos legais:** consulte `LICENSE`, `THIRD_PARTY_LICENSES.md`, `docs/TERMOS_DE_USO.md`, `docs/POLITICA_DE_PRIVACIDADE.md`, `SECURITY.md` e a aba **Configurações → Sobre**.
