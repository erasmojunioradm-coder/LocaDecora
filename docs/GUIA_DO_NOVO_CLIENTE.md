# Guia do Novo Cliente — LocaDecora Er. Jr

Este guia explica, em linguagem simples e sem termos complicados, como instalar o **LocaDecora Er. Jr**, configurar sua empresa, fazer a primeira locação e proteger seus dados com backup.

---

## 1. Como baixar e instalar

1. Baixe o instalador da página oficial de **Releases** do projeto:
   - **Windows:** arquivo `LocaDecora-Setup-<versao>.exe`
   - **Linux (Ubuntu / Pop!_OS / Debian):** arquivo `locadecora_<versao>_amd64.deb`
   - Baixe também o arquivo **`SHA256SUMS.txt`** da mesma release (usado para conferir se o arquivo chegou inteiro e sem alteração).

### Como conferir o código SHA-256 (recomendado)

O código **SHA-256** funciona como uma "impressão digital" do instalador. Comparar esse código garante que o arquivo baixado é exatamente o mesmo publicado na release.

- **No Windows (PowerShell):**
  1. Abra o menu Iniciar, digite **PowerShell** e abra.
  2. Rode o comando (trocando o nome da versão se necessário):
     ```powershell
     Get-FileHash "$env:USERPROFILE\Downloads\LocaDecora-Setup-1.30.8.exe" -Algorithm SHA256
     ```
  3. Abra o arquivo `SHA256SUMS.txt` no Bloco de Notas e confira se o código exibido em **Hash** é **exatamente igual** (sem diferenciar maiúsculas e minúsculas) ao código da linha do instalador `.exe`.

- **No Linux (Terminal):**
  1. Abra o Terminal na pasta `Downloads`.
  2. Rode:
     ```bash
     sha256sum -c --ignore-missing SHA256SUMS.txt
     ```
  3. Deve aparecer **`OK`** ao lado do arquivo `.deb`.

> Se os códigos **não** baterem, **não instale** o arquivo: apague-o e baixe novamente da página oficial de Releases.

### Instalando no Windows

1. Dê um duplo clique em `LocaDecora-Setup-<versao>.exe`.
2. **Sobre a tela azul *"O Windows protegeu o computador"* / *"Editor desconhecido"*:**
   - Esse aviso aparece porque o instalador gratuito **ainda não tem assinatura digital paga** da Microsoft — ele **não** significa vírus.
   - Depois de confirmar que baixou da fonte oficial e que o **SHA-256** conferiu, clique em **Mais informações** e depois em **Executar assim mesmo**.
3. Siga as etapas na tela para concluir a instalação.

### Instalando no Linux (Ubuntu / Pop!_OS / Debian)

- **Jeito fácil:** dê um duplo clique no arquivo `.deb` baixado e clique em **Instalar**.
- **Pelo Terminal:** dentro da pasta `Downloads`, execute:
  ```bash
  sudo apt update
  sudo apt install ./locadecora_*.deb
  ```

---

## 2. Primeiro uso: criar administrador e cadastrar sua empresa

Ao abrir o **LocaDecora Er. Jr** pela primeira vez, o assistente inicial vai guiar você:

1. **Crie o usuário Administrador:** defina nome, login e uma **senha forte** (guarde em local seguro).
2. **Preencha os dados da sua empresa:**
   - Nome fantasia e razão social;
   - CNPJ ou CPF;
   - Telefone / WhatsApp e e-mail;
   - Endereço e cidade (usada nos documentos e no foro dos contratos);
   - Instagram e chave Pix (opcional).
3. **Adicione a logo da sua empresa (opcional):** depois de entrar, vá em **Administração → Dados da empresa → Logo** para enviar uma imagem PNG ou JPG. Ela aparecerá em orçamentos, contratos, recibos, checklists e vitrine.
4. **Se quiser testar sem risco:** use o **Modo Treinamento** (pela tecla **`F1`** / botão **`?`** no topo). Tudo o que você fizer lá fica separado dos dados reais.

---

## 3. Como cadastrar produtos

1. No menu lateral, abra **Estoque / Catálogo**.
2. Clique em **Novo produto**.
3. Preencha nome, categoria, quantidade total disponível, **valor único da locação** (por evento, não por diária) e valor de reposição em caso de dano ou perda.
4. Se quiser, adicione foto do item e salve.
5. Para pacotes prontos (ex.: *Kit Festa Completa*), use a opção de **Kits**.

---

## 4. Como fazer a primeira locação

1. **Cadastre o cliente** (em **Clientes → Novo cliente**): preencha nome, telefone e CPF/CNPJ. Ao digitar o CEP, o endereço é preenchido automaticamente se houver internet.
2. **Crie um orçamento ou locação:**
   - Escolha o cliente, o tipo de evento e as datas de **retirada/entrega**, **evento** e **devolução**;
   - Adicione os produtos (o sistema avisa se já estiverem reservados nessa data);
   - Informe sinal, saldo e caução (se usar).
3. **Gere o contrato e o recibo:** revise os dados e imprima ou salve em PDF.
   > **Importante:** os modelos de contrato que vêm no programa são **modelos de partida**. Revise-os com um advogado antes de usar com clientes reais.
4. **Registre pagamentos** no **Financeiro** ou **PDV** e acompanhe saída e devolução pelo **Checklist / Romaneio**.

---

## 5. Como fazer backup e restaurar seus dados

Como todos os dados ficam **no seu computador**, fazer backup regularmente é essencial (por exemplo, toda sexta-feira e antes de atualizar o programa):

### Fazer backup
1. Abra **Configurações → Atualizações** (ou a área de Backup do menu).
2. Clique em **Gerar backup** para salvar um arquivo **`.zip`**.
3. Copie esse arquivo para **fora do computador** (pen drive, HD externo ou nuvem de confiança).

### Restaurar backup
1. Em **Backup / Restauração**, selecione o arquivo **`.zip`** salvo anteriormente.
2. Confirme a restauração (atenção: isso substitui os dados atuais pelos dados do backup escolhido).
3. O sistema recarrega os dados — inclusive sua **logo**, clientes, produtos, contratos e financeiro.

---

## 6. Precisa de ajuda dentro do programa?

- Aperte **`F1`** (ou clique no botão **`?`** no topo) para abrir a **Central de Ajuda offline**.
- Para conferir versão, licença e avisos legais, abra **Configurações → Sobre**.
- Lembre-se: o software é gratuito e fornecido **sem garantia**. A responsabilidade por backups, contratos, impostos e cumprimento da LGPD é de cada empresa usuária.
