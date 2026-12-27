# Política de Segurança — LocaDecora Er. Jr

> **Aviso (rascunho: não é aconselhamento jurídico):** Este documento é um rascunho de referência para divulgação responsável de falhas. Ajuste os canais de contato antes da publicação oficial do repositório.

## Versões suportadas

Como o projeto é disponibilizado gratuitamente e sem garantia formal de suporte, recomenda-se sempre manter a instalação na versão mais recente publicada.

| Versão | Status |
| --- | --- |
| Série atual (`1.30.x`) | Recebe correções conforme disponibilidade dos mantenedores |
| Versões anteriores | Sem suporte garantido |

## Como reportar uma vulnerabilidade de forma privada

Se você encontrar uma falha de segurança (por exemplo, bypass de permissão local, exposição indevida de dados em backup/impressão, XSS, injeção em HTML/SQLite ou problema no atualizador), **não abra uma issue pública**.

Utilize o canal privado oficial abaixo:

1. **Relatório privado de vulnerabilidades do GitHub:** use a aba *Security → Advisories → Report a vulnerability* no repositório oficial: `https://github.com/erasmojunioradm-coder/LocaDecora/security/advisories`.

## O que incluir no relato

- Versão do **LocaDecora Er. Jr** (visível em **Configurações → Sobre**);
- Sistema operacional (Windows, Linux ou navegador);
- Descrição clara do problema e impacto esperado;
- Passos mínimos para reproduzir (sem incluir dados reais de clientes).

## Compromisso de boa-fé

Os mantenedores agradecem relatos feitos de forma responsável. Como o projeto é mantido de forma independente, os prazos de resposta e correção dependem da disponibilidade da equipe e da gravidade da falha.

## Notas de segurança para empresas usuárias

- Proteja o acesso ao computador e ao diretório de dados locais (`userData/LocaDecora`).
- Armazene backups fora do equipamento principal e evite compartilhar arquivos `.zip`/`.json` por canais públicos.
- Caso configure tokens do GitHub (repositório privado) ou credenciais da API oficial do WhatsApp, nunca os compartilhe em capturas de tela ou repositórios públicos.
