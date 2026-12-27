# Como ligar a API Oficial do WhatsApp (Meta Cloud API) — LocaDecora Er. Jr

Este guia explica passo a passo como ativar o **envio direto** e o **recebimento de mensagens via Webhook / Caixa de Entrada** usando exclusivamente a **API Oficial do WhatsApp Cloud da Meta** — sem risco de bloqueio de número por automações não oficiais.

> **Importante:** sem configurar nada aqui, o **LocaDecora Er. Jr** continua funcionando normalmente no **Modo Link oficial `wa.me`** (gratuito).

---

## 1. Pré-requisitos na Meta

1. Conta no **Meta Business Manager** com a empresa verificada (recomendado para limites maiores).
2. Aplicativo criado em **Meta for Developers** (`developers.facebook.com`) com o produto **WhatsApp** adicionado.
3. Número de telefone dedicado conectado ao WhatsApp Cloud API (não pode estar logado simultaneamente no aplicativo comum de celular).

---

## 2. Variáveis de ambiente no servidor (`.env`)

Por segurança, os tokens e segredos da Meta **nunca são digitados na tela do navegador** — eles ficam apenas nas variáveis de ambiente do servidor (`.env` ou variáveis do host):

```env
# Versão da Graph API da Meta
WHATSAPP_API_VERSION="v21.0"

# ID do número no painel WhatsApp > Configuração da API
WHATSAPP_PHONE_NUMBER_ID="123456789012345"

# Token de acesso permanente de Usuário do Sistema (Meta Business Settings)
WHATSAPP_ACCESS_TOKEN="EAAG..."

# Token secreto criado por você para validar o Webhook na Meta
WHATSAPP_WEBHOOK_VERIFY_TOKEN="ld_meu_token_seguro_2026"

# App Secret encontrado em Meta for Developers > Configurações do App > Básico
WHATSAPP_APP_SECRET="abcdef1234567890abcdef1234567890"
```

---

## 3. Como ligar a Caixa de Entrada (Webhook)

1. Exponha o servidor HTTP do **LocaDecora Er. Jr** em um endereço **HTTPS** público (ex.: proxy reverso Nginx, Cloudflare Tunnel ou servidor cloud).
2. No painel **Meta for Developers > WhatsApp > Configuração > Webhook**:
   - **URL de retorno de chamada (Callback URL):** `https://SEU-DOMINIO/api/whatsapp/webhook`
   - **Token de verificação:** o mesmo valor definido em `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
3. Clique em **Verificar e salvar**. O servidor valida o token em tempo constante no endpoint `GET /api/whatsapp/webhook` e devolve o desafio da Meta.
4. Na lista **Campos do Webhook**, assine:
   - `messages` (para receber respostas dos clientes na aba **Caixa de entrada**)
   - Acompanhe também atualizações `sent`, `delivered`, `read` e `failed` nos **Disparos**.

---

## 4. Segurança verificada no servidor

- **Assinatura HMAC-SHA256 (`X-Hub-Signature-256`):** todo `POST /api/whatsapp/webhook` é recusado (`403` ou `503` em modo *fail-closed*) se `WHATSAPP_APP_SECRET` não estiver definido ou se a assinatura da Meta não conferir com os bytes originais da requisição.
- **Proteção Anti-CSRF e Cookie `HttpOnly`:** a leitura da caixa de entrada (`GET /api/whatsapp/inbox`) e o disparo ativo (`POST /api/whatsapp/send`) exigem sessão interna (`ld_session`) ou cabeçalho `X-LD-CSRF-Token`.
- **LGPD & limites operacionais:** cada empresa mantém controle na interface para **horário de silêncio**, **limite diário de disparos** e marcação **Não perturbe (LGPD)** por cliente.

---

## 5. Modelos recomendados para aprovar na Meta

Para iniciar conversas fora da janela de 24h, cadastre na Meta os templates em **Português (Brasil)** alinhados à aba **Modelos**:

- `ld_confirmacao_sinal` — confirmação de recebimento do sinal e reserva das peças.
- `ld_lembrete_entrega` — janela de entrega/retirada do pedido.
- `ld_lembrete_devolucao` — lembrete amigável da data de devolução.
- `ld_retorno_orcamento` — acompanhamento de proposta comercial.

---

## 6. Resolução rápida de problemas

- **"API Oficial em espera (.env)":** confirme que `WHATSAPP_PHONE_NUMBER_ID` e `WHATSAPP_ACCESS_TOKEN` estão definidos no ambiente do servidor e reinicie o processo. Enquanto isso, o link oficial **`wa.me`** segue funcionando como alternativa.
- **"Assinatura HMAC inválida":** verifique se o proxy reverso não alterou o corpo JSON nem removeu o cabeçalho `X-Hub-Signature-256`.
- **Webhook não verifica na Meta:** confirme que o endereço usa HTTPS válido e que `WHATSAPP_WEBHOOK_VERIFY_TOKEN` no servidor é idêntico ao digitado no painel da Meta.
