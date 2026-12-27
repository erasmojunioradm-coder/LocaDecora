# Política de Privacidade — LocaDecora Er. Jr

> **Aviso (rascunho: não é aconselhamento jurídico):** Este documento é um rascunho informativo e **não constitui aconselhamento jurídico**. Revise com um advogado antes de publicar ou distribuir comercialmente o software.

**Última atualização do rascunho:** 2026-12-27  
**Titular de referência:** LocaDecora Er. Jr

## 1. Princípio geral: dados 100% locais

O **LocaDecora Er. Jr** foi projetado para funcionar prioritariamente de forma **local** no computador da empresa usuária.

- Os dados operacionais (clientes, orçamentos, contratos, produtos, locações, pagamentos, auditoria, usuários, logo da empresa e preferências) ficam armazenados localmente no banco SQLite e no armazenamento local do aplicativo, dentro da pasta de dados do sistema (`userData/LocaDecora`).
- Os autores e mantenedores do **LocaDecora Er. Jr** **não coletam, não recebem, não vendem e não armazenam** dados de clientes finais, faturamento, contratos ou telemetria de uso.

## 2. Papel perante a LGPD (Lei nº 13.709/2018)

Cada empresa que instala e utiliza o **LocaDecora Er. Jr** atua como **controladora** dos dados pessoais que cadastra (clientes, pessoas autorizadas, fornecedores e equipe interna).

Por isso, cabe à empresa usuária:

- Informar seus clientes sobre a finalidade e a base legal do tratamento dos dados;
- Restringir o acesso ao computador e às contas internas de usuários com senhas fortes e perfis adequados;
- Atender pedidos de acesso, correção ou exclusão de dados pessoais diretamente no aplicativo;
- Proteger arquivos de backup exportados (arquivos `.zip` ou `.json`), que podem conter dados pessoais.

## 3. Conexões externas à internet

Embora os dados fiquem no computador local, o aplicativo pode realizar ou abrir as seguintes conexões externas **apenas** quando acionadas pelo usuário ou pela configuração de atualizações/integrações:

| Serviço externo | Domínio / destino | Finalidade | Dados enviados |
| --- | --- | --- | --- |
| **ViaCEP** | `https://viacep.com.br` | Preenchimento automático de endereço ao consultar um CEP no cadastro de cliente. | Apenas o número do CEP digitado. |
| **GitHub Releases** | `https://api.github.com` / `https://github.com` | Verificação manual ou configurada de novas versões e download do instalador do repositório configurado (padrão: `erasmojunioradm-coder/LocaDecora`). | Requisição HTTP padrão (e token opcional apenas se configurado localmente para repositório privado). |
| **WhatsApp (link `wa.me`)** | `https://wa.me` | Abrir conversa no WhatsApp Web/Desktop com mensagem pronta ao clicar em enviar. | Telefone e texto da mensagem preparados pelo usuário, abertos no navegador externo. |
| **WhatsApp Cloud API (Meta) — opcional** | `https://graph.facebook.com` | Envio direto de mensagens apenas se a própria empresa configurar variáveis de ambiente e credenciais da Meta no servidor/ambiente local. | Telefone do destinatário e conteúdo da mensagem enviados diretamente à Meta com as credenciais da empresa. |

## 4. Cookies, rastreadores e telemetria

O **LocaDecora Er. Jr** não inclui rastreadores de publicidade, pixels de terceiros, ferramentas de analytics remotas ou envio automático de relatórios de erro para servidores externos. Logs de diagnóstico permanecem no próprio equipamento da empresa usuária.

## 5. Segurança local

O aplicativo conta com mecanismos locais como perfis de acesso, trilha de auditoria interna, política restritiva de conteúdo (CSP) no Electron e exportação de backups manuais e automáticos. A segurança física do equipamento, do sistema operacional e dos backups externos é de responsabilidade da empresa usuária.

## 6. Revisão desta política

Como o aplicativo pode evoluir com novas integrações em versões futuras, esta política deve ser revisada antes de cada lançamento público e validada por profissional jurídico quando aplicável.
