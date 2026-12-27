# Guia para Desenvolvedores — LocaDecora Er. Jr

Este documento reúne a visão técnica do **LocaDecora Er. Jr** para quem deseja rodar o projeto localmente, contribuir com correções, executar testes ou gerar instaladores.

Para informações gerais do produto, veja o [`README.md`](../README.md).

---

## Stack principal

- **Interface:** React 19, TypeScript, Tailwind CSS 4, Vite 8, Zustand, Lucide React, Recharts
- **Desktop:** Electron 45 + `electron-builder` 26 + `electron-updater`
- **Persistência local:** SQLite (`better-sqlite3` no Electron) e IndexedDB (`dexie` no navegador), com esquema em `APP_SCHEMA_VERSION = 3`
- **Fontes offline:** `@fontsource/playfair-display`, `@fontsource/plus-jakarta-sans`, `@fontsource/jetbrains-mono`, `@fontsource/great-vibes`
- **Servidor HTTP opcional (API WhatsApp Meta Cloud):** Express (`server.ts`)
- **Testes:** Vitest 5

---

## Estrutura resumida

```text
branding/                  # Ícones-fonte permanentes (icon.png, favicon.png)
docs/                      # Documentação pública e técnica
electron/                  # Processo principal, preload, SQLite, cofre safeStorage e atualizador
public/                    # Arquivos estáticos e favicon
scripts/                   # Scripts de build do Electron e geração de ícones
src/
  components/              # Componentes visuais base (UiPrimitives), layout e views principais
  config/                  # Configuração central (brand.config.ts em TS puro, app.config.ts)
  data/                    # Repositórios SQLite/Dexie, migrações e extrator relacional
  design/                  # Tokens visuais e temas
  modules/                 # Módulos de negócio (acesso, catálogo, clientes, contratos, etc.)
  shared/                  # Utilitários compartilhados (storage, impressão, logo da empresa, semver)
  version.ts               # Fonte única da versão (lê package.json)
server.ts                  # Servidor Express (dev e rotas opcionais da API oficial do WhatsApp)
tests/                     # Suíte de testes automatizados (Vitest)
```

> **Regra importante:** `src/config/brand.config.ts` deve permanecer **TypeScript puro** (sem imports de React, CSS, imagens ou hooks), pois também é importado pelo processo principal do Electron (`electron/main.ts`).

---

## Pré-requisitos

- **Node.js 22** (mesma versão usada no CI)
- **npm** (com `--legacy-peer-deps` quando necessário, conforme `.github/workflows/build.yml`)
- No Windows/Linux, ferramentas de compilação nativa caso precise reconstruir `better-sqlite3`

---

## Como rodar em desenvolvimento

```bash
npm install --legacy-peer-deps
node scripts/ensure-icons.mjs
npm run dev
```

O servidor sobe em `http://localhost:3000` (via `tsx server.ts`, montando o Vite em modo desenvolvimento).

---

## Comandos principais

| Comando | O que faz |
| --- | --- |
| `node scripts/ensure-icons.mjs` | Copia os ícones de `branding/` para `build/` e `public/favicon.png`. |
| `npm run typecheck` | Executa `tsc --noEmit` no app web e em `tsconfig.electron.json`. |
| `npm run lint` | Mesma checagem de tipos (`tsc`) para app e Electron. |
| `npm test` | Executa toda a suíte Vitest (`vitest run`). |
| `npm run build` | Gera o bundle web (`dist/`) e o bundle Electron (`dist-electron/`). |
| `npm run dist` | Executa `build` e empacota o instalador localmente com `--publish never`. |
| `npm run dist:dir` | Gera apenas a pasta desempacotada em `release/` (útil para inspeção rápida). |
| `npm run clean` | Remove `dist`, `dist-electron`, `release` e `server.js`. |

### Verificação recomendada antes de enviar alterações

```bash
node scripts/ensure-icons.mjs && npm run typecheck && npm test && npm run build
```

---

## Variáveis de ambiente (`.env.example`)

Nenhuma chave ou senha deve ser gravada no código-fonte. Copie `.env.example` para `.env` apenas se for usar recursos opcionais de servidor:

- `APP_URL`: URL base da aplicação em hospedagem web (opcional)
- `WHATSAPP_API_VERSION`: versão da Graph API da Meta (ex.: `v21.0`)
- `WHATSAPP_PHONE_NUMBER_ID`: ID do número no WhatsApp Cloud API
- `WHATSAPP_ACCESS_TOKEN`: token permanente de Usuário do Sistema
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: token de verificação do webhook
- `WHATSAPP_APP_SECRET`: App Secret usado para validar `X-Hub-Signature-256`

Detalhes completos em [`docs/COMO_LIGAR_WHATSAPP_API.md`](COMO_LIGAR_WHATSAPP_API.md).

---

## Empacotamento e repositório de atualizações

- As configurações de empacotamento ficam alinhadas em `package.json` (bloco `"build"`, que tem precedência no `electron-builder`) e `electron-builder.yml`.
- A pasta de dados do aplicativo é definida explicitamente como `userData/LocaDecora`.
- O repositório oficial de atualizações configurado é `erasmojunioradm-coder/LocaDecora`.
- O workflow de CI/CD está em `.github/workflows/build.yml` e só dispara a publicação automática quando a versão em `package.json` ainda não foi lançada como release publicada.
- Consulte [`docs/COMO_PUBLICAR_UMA_VERSAO.md`](COMO_PUBLICAR_UMA_VERSAO.md) e [`docs/ASSINATURA_DIGITAL_WINDOWS.md`](ASSINATURA_DIGITAL_WINDOWS.md).

---

## Segurança local e privacidade

- IPC no Electron protegido por validação uniforme de remetente (`assertAuthorizedSender`).
- Tokens privados de atualização armazenados via cofre nativo `electron.safeStorage`.
- Política restritiva de conteúdo (CSP) liberando apenas `self`, `https://api.github.com` e `https://viacep.com.br`.
- Upload de **logo da empresa** restrito a imagens base64 seguras (PNG/JPG redimensionadas no máximo a 600 px e 300 KB).
- Sessão da API interna do WhatsApp protegida por cookie `HttpOnly` (`ld_session`) e cabeçalho `X-LD-CSRF-Token`.
