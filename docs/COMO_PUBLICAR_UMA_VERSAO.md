# Como publicar uma nova versão do LocaDecora Er. Jr

Este guia explica, passo a passo, como transformar alterações do projeto nos instaladores prontos do **Windows (`.exe`)** e **Linux (`.deb`)** — junto com o arquivo de conferência **`SHA256SUMS.txt`** — nas **Releases** do GitHub.

---

## Parte 1 — Preparar o repositório (apenas uma vez)

1. Use o repositório oficial no GitHub (`erasmojunioradm-coder/LocaDecora`), mantendo o histórico limpo.
2. Ative a **verificação em duas etapas (2FA)** na sua conta do GitHub.
3. Confira se o arquivo **`.github/workflows/build.yml`** existe no repositório.
4. Confirme que o dono e o nome do repositório estão configurados como `erasmojunioradm-coder/LocaDecora` em `src/config/app.config.ts`, `package.json` (`homepage`, `repository.url`, `build.publish`) e `electron-builder.yml` (`publish`).

---

## Parte 2 — Como lançar uma nova versão

O workflow do GitHub só cria e publica uma nova release quando a versão em `package.json` ainda não foi publicada:

1. Atualize os três arquivos abaixo antes de enviar ao ramo `main`:
   - `package.json` → novo número em `"version"` (ex.: `"1.0.0"` no primeiro lançamento público);
   - `RELEASE_NOTES.md` → resumo das novidades em linguagem simples;
   - `CHANGELOG.md` → registro técnico/histórico da versão.
2. Envie o código aprovado para o ramo `main` (o GitHub Actions iniciará automaticamente).

---

## Parte 3 — Conferir o build na aba "Actions"

1. Abra seu repositório no GitHub e clique em **Actions**.
2. Abra a execução mais recente (**"Construir e publicar instaladores"**).
3. As 4 etapas executam em sequência:
   - **`testar`** → roda `ensure-icons`, `typecheck`, `lint`, `npm test` e `npm run build`.
   - **`preparar`** → verifica se a tag `v<versao>` já está publicada e cria o rascunho da release com `RELEASE_NOTES.md`.
   - **`construir`** → gera em paralelo os instaladores **Windows** (`LocaDecora-Setup-*.exe`) e **Linux** (`locadecora_*_amd64.deb`) e anexa os arquivos ao rascunho.
   - **`publicar`** → baixa os instaladores do rascunho, gera e envia o arquivo **`SHA256SUMS.txt`**, e publica a release como *Latest*.

Se alguma etapa mostrar um **X vermelho**, a release **não** é publicada automaticamente para evitar distribuir arquivos quebrados.

---

## Parte 4 — Conferir e publicar `SHA256SUMS.txt`

O workflow `.github/workflows/build.yml` gera e anexa automaticamente o `SHA256SUMS.txt` antes de liberar a release.

Caso precise gerar manualmente no seu computador (por exemplo, em um build local feito com `npm run dist`):

- **Linux / macOS / Git Bash:**
  ```bash
  cd release
  sha256sum LocaDecora-Setup-*.exe locadecora_*.deb > SHA256SUMS.txt
  cat SHA256SUMS.txt
  ```

- **Windows (PowerShell):**
  ```powershell
  Get-ChildItem release\LocaDecora-Setup-*.exe | ForEach-Object {
    $hash = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower()
    "$hash  $($_.Name)"
  } | Out-File -Encoding ascii release\SHA256SUMS.txt
  ```

Envie o `SHA256SUMS.txt` na mesma página da Release (ao lado do `.exe`, `.deb` e `latest.yml`).

---

## Parte 5 — Arquivos esperados na Release

Na página de **Releases**, confira se constam:

- **`LocaDecora-Setup-X.Y.Z.exe`** — instalador para Windows (64 bits)
- **`latest.yml`** — manifesto usado pelo atualizador automático no Windows
- **`locadecora_X.Y.Z_amd64.deb`** — instalador para Linux (Ubuntu / Pop!_OS / Debian)
- **`latest-linux.yml`** *(quando gerado)* — manifesto de verificação no Linux
- **`SHA256SUMS.txt`** — hashes SHA-256 dos instaladores para conferência de integridade
- Texto de `RELEASE_NOTES.md` no corpo da release

---

## Parte 6 — Testar a instalação antes de divulgar

Siga o [**Guia do Novo Cliente**](GUIA_DO_NOVO_CLIENTE.md):

1. Baixe os arquivos da Release e valide o **SHA-256** com `SHA256SUMS.txt`.
2. Teste no Windows (incluindo o comportamento do aviso *"Editor desconhecido"* se não houver assinatura digital) e no Linux.
3. Confirme que os dados ficam em `userData/LocaDecora` e que a verificação de atualizações em **Configurações → Atualizações** responde sem erro.

---

## Parte 7 — Ícone personalizado

Os ícones de build (`build/icon.png`, `build/icons/*.png`) e `public/favicon.png` são copiados automaticamente por `scripts/ensure-icons.mjs` a partir de:

- `branding/icon.png` (`1024×1024` PNG quadrado)
- `branding/favicon.png` (`64×64` PNG)

Para trocar a arte do instalador no futuro, substitua esses arquivos em `branding/` e execute `node scripts/ensure-icons.mjs`.

---

## Parte 8 — Assinatura digital no Windows (opcional)

Por padrão, o workflow compila o `.exe` sem certificado pago. Quando desejar exibir um publicador verificado no Windows, siga [`docs/ASSINATURA_DIGITAL_WINDOWS.md`](ASSINATURA_DIGITAL_WINDOWS.md).
