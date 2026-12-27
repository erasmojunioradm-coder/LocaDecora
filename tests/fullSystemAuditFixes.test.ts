import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccessStore } from '../src/modules/acesso/accessStore';
import { hashPasswordWithSalt, hashPin } from '../src/modules/acesso/crypto';
import { DEFAULT_RENTAL_RULES } from '../src/modules/acesso/defaults';
import {
  decodeAndVerifyBackupEnvelope,
  encodeBackupEnvelope,
  extractAttachmentsFromStoredZip,
} from '../src/modules/backup/backupCryptoAndZip';
import { useBackupStore } from '../src/modules/backup/backupStore';
import {
  clearMemorySignedAttachmentsForTest,
  restoreSerializedSignedAttachments,
  saveSignedAttachment,
} from '../src/modules/contratos/signedAttachmentStorage';
import {
  addMonthsIso,
  buildCashFlowSeries,
} from '../src/modules/financeiro/financeCalculations';
import { computeLateFeeCents } from '../src/modules/locacao/rentalPricing';
import { usePdvStore } from '../src/modules/pdv/pdvStore';
import { createStoredZip } from '../src/modules/relatorios/exportHelpers';
import { buildQrSvgMarkup } from '../src/modules/vitrine/qrSvg';
import {
  buildOpenGraphSvg1200x630,
  generateStaticVitrineFiles,
  sanitizeHexColor,
  sanitizeVitrineBaseUrl,
  sanitizeVitrineHref,
} from '../src/modules/vitrine/vitrineEngine';
import { buildVitrineSnapshot } from '../src/modules/vitrine/vitrineEngine';
import { useVitrineStore } from '../src/modules/vitrine/vitrineStore';
import { useCatalogStore } from '../src/modules/catalogo/catalogStore';
import { usePurchaseStore } from '../src/modules/compras/purchaseStore';
import { useAccountantStore } from '../src/modules/financeiro/accountantStore';
import { useFinanceStore } from '../src/modules/financeiro/financeStore';
import { useAdvancedRentalsStore } from '../src/modules/locacao/advanced/advancedStore';
import { useRentalsStore } from '../src/modules/locacao/rentalsStore';
import { useQuotesStore } from '../src/modules/orcamentos/quotesStore';
import { enterTrainingMode, exitTrainingMode } from '../src/modules/ajuda/trainingMode';
import { normalizeToLocalDate, todayLocal } from '../src/shared/utils/dates';

describe('Auditoria completa do sistema — regressões corrigidas', () => {
  const initialAccessSnapshot = useAccessStore.getState();

  beforeEach(() => {
    clearMemorySignedAttachmentsForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAccessStore.setState({
      users: initialAccessSnapshot.users,
      currentUserId: initialAccessSnapshot.currentUserId,
      isAuthenticated: initialAccessSnapshot.isAuthenticated,
      accessCorrupted: initialAccessSnapshot.accessCorrupted,
      company: initialAccessSnapshot.company,
      auditLogs: initialAccessSnapshot.auditLogs,
      trashItems: initialAccessSnapshot.trashItems,
      inactivityMinutes: initialAccessSnapshot.inactivityMinutes,
      alertLeadHours: initialAccessSnapshot.alertLeadHours,
    });
  });

  it('sanitiza cores CSS/SVG, URLs de botões e baseUrl/robots.txt na vitrine exportada e no QR Code', () => {
    expect(sanitizeHexColor('#0B1E6E', '#111111')).toBe('#0B1E6E');
    expect(sanitizeHexColor('red;background:url(javascript:alert(1))', '#111111')).toBe('#111111');
    expect(sanitizeVitrineHref('javascript:alert(1)')).toBe('#');
    expect(sanitizeVitrineHref('data:text/html,<script>alert(1)</script>')).toBe('#');
    expect(sanitizeVitrineHref('//evil.example/path')).toBe('#');
    expect(sanitizeVitrineHref('/kits/')).toBe('/kits/');
    expect(sanitizeVitrineHref('https://example.com/insta')).toBe('https://example.com/insta');
    expect(sanitizeVitrineBaseUrl('https://evil.example\r\nDisallow: /')).toBe(
      'https://sua-vitrine.example'
    );
    expect(sanitizeVitrineBaseUrl('javascript:alert(1)')).toBe('https://sua-vitrine.example');

    const qr = buildQrSvgMarkup('https://example.com', 120, '#fff" onload="alert(1)', 'url(#x)');
    expect(qr).toContain('fill="#0E1A3B"');
    expect(qr).toContain('fill="#FFFFFF"');
    expect(qr).not.toContain('onload=');

    const og = buildOpenGraphSvg1200x630({
      siteTitle: 'Loja Teste',
      eyebrow: 'Acervo',
      title: 'Peça',
      subtitle: 'Descrição',
      accentHex: '#fff" onclick="alert(1)',
    });
    expect(og).toContain('fill="#0B1E6E"');
    expect(og).not.toContain('onclick=');

    const vitrineState = useVitrineStore.getState();
    const snapshot = buildVitrineSnapshot({
      config: {
        ...vitrineState.config,
        primaryColor: '#0B1E6E; } body { display:none }',
        goldColor: 'expression(alert(1))',
        customDomain: 'https://loja.example\r\nUser-agent: evil',
        linkTreeButtons: [
          {
            id: 'btn-bad',
            label: 'Malicioso',
            subtitle: 'Teste',
            targetPath: 'javascript:alert(1)',
          },
          {
            id: 'btn-ok',
            label: 'Kits',
            subtitle: 'Ver',
            targetPath: '/kits/',
          },
        ],
      },
      products: [],
      categories: [],
      kits: [],
      albums: [],
      photos: [],
      rentals: [],
      maintenanceOrders: [],
      thirdPartyItems: [],
      rentalRules: DEFAULT_RENTAL_RULES,
      productOverrides: {},
      kitOverrides: {},
      hiddenCategoryIds: [],
      todayIso: '2026-12-27',
      nowTimeLabel: '12:00',
    });

    const files = generateStaticVitrineFiles(snapshot);
    const css = files.find((f) => f.path === 'assets/vitrine.css')?.content ?? '';
    const linksHtml = files.find((f) => f.path === 'links/index.html')?.content ?? '';
    const robots = files.find((f) => f.path === 'robots.txt')?.content ?? '';

    expect(css).toContain('--accent:#0B1E6E;--gold:#DFBC72;');
    expect(css).not.toContain('expression(');
    expect(linksHtml).not.toContain('javascript:');
    expect(linksHtml).toContain('href="/kits/"');
    expect(robots.split('\n').filter(Boolean).length).toBe(3);
  });

  it('calcula vencimento mensal com clamp no fim do mês e preserva saldo realizado igual a zero', () => {
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIso('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonthsIso('2026-03-31', 1)).toBe('2026-04-30');
    expect(addMonthsIso('2026-12-31', 2)).toBe('2027-02-28');

    const series = buildCashFlowSeries({
      receivables: [
        {
          id: 'r1',
          codigo: 'R1',
          origem: 'manual',
          clienteNome: 'Cliente',
          descricao: 'Entrada',
          parcelaAtual: 1,
          totalParcelas: 1,
          vencimento: '2026-12-10',
          dataPagamento: '2026-12-10',
          valorOriginalCents: 10000,
          valorPagoCents: 5000,
          jurosPercentMes: 0,
          multaPercent: 0,
          contaId: 'acc-1',
          manual: true,
          diasAtraso: 0,
          jurosCents: 0,
          multaCents: 0,
          saldoAbertoCents: 5000,
          valorAtualizadoCents: 10000,
          status: 'a_vencer',
        },
      ],
      payables: [
        {
          id: 'p1',
          codigo: 'P1',
          descricao: 'Saída',
          categoria: 'Outros',
          centroCusto: 'Administrativo',
          vencimento: '2026-12-10',
          dataPagamento: '2026-12-10',
          valorCents: 2000,
          valorPagoCents: 5000,
          recorrencia: 'unica',
          contaId: 'acc-1',
          diasAtraso: 0,
          saldoAbertoCents: 0,
          status: 'pago',
        },
      ],
      accounts: [
        {
          id: 'acc-1',
          nome: 'Caixa',
          tipo: 'caixa_loja',
          saldoInicialCents: 10000,
          ativo: true,
        },
      ],
      accountFilterId: 'todas',
      granularity: 'dia',
      todayIso: '2026-12-27',
    });

    // Realizado líquido foi 0 (5000 - 5000), não pode cair para o previsto (10000 - 2000 = 8000)
    expect(series[0].saldoProjetadoCents).toBe(10000);
  });

  it('respeita multa/taxa de atraso explicitamente configurada como zero', () => {
    expect(
      computeLateFeeCents(20000, 3, {
        ...DEFAULT_RENTAL_RULES,
        atrasoTipo: 'valor_fixo_dia',
        atrasoValorCentavos: 0,
      })
    ).toBe(0);
    expect(
      computeLateFeeCents(20000, 3, {
        ...DEFAULT_RENTAL_RULES,
        atrasoTipo: 'valor_unico',
        atrasoValorCentavos: 0,
      })
    ).toBe(0);
    expect(
      computeLateFeeCents(20000, 3, {
        ...DEFAULT_RENTAL_RULES,
        atrasoTipo: 'percentual_dia',
        atrasoPercentDia: 0,
      })
    ).toBe(0);
  });

  it('bloqueia schemaVersion inválido no backup e filtra extensões/chaves maliciosas nos anexos', async () => {
    const encoded = await encodeBackupEnvelope({
      appVersion: '1.30.8',
      schemaVersion: 3,
      createdAtIso: '2026-12-27T12:00:00.000Z',
      data: { ok: true },
    });
    const parsed = JSON.parse(encoded.envelopeJson) as Record<string, unknown>;
    parsed.schemaVersion = 0;
    const badZero = await decodeAndVerifyBackupEnvelope({
      envelopeJson: JSON.stringify(parsed),
      currentSchemaVersion: 3,
    });
    expect(badZero.ok).toBe(false);

    parsed.schemaVersion = 1.5;
    const badFloat = await decodeAndVerifyBackupEnvelope({
      envelopeJson: JSON.stringify(parsed),
      currentSchemaVersion: 3,
    });
    expect(badFloat.ok).toBe(false);

    const zipBytes = createStoredZip([
      { name: 'manifest.json', content: JSON.stringify({ anexosContratos: [] }) },
      { name: 'anexos-contratos/.', content: 'x' },
      { name: 'anexos-contratos/script.html', content: '<script>1</script>' },
      { name: 'anexos-contratos/contrato-ok.pdf', content: '%PDF-1.4' },
    ]);
    const extracted = extractAttachmentsFromStoredZip(zipBytes);
    expect(extracted.map((e) => e.storageKey)).toEqual(['contrato-ok.pdf']);

    const badKeySave = await saveSignedAttachment({
      storageKey: 'contrato.html',
      fileName: 'contrato.pdf',
      bytes: new Uint8Array([37, 80, 68, 70]),
    });
    expect(badKeySave.ok).toBe(false);

    const restoredCount = await restoreSerializedSignedAttachments([
      {
        storageKey: 'corrompido.pdf',
        fileName: 'corrompido.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 3,
        sha256: 'abc',
        savedAtIso: '2026-12-27T12:00:00.000Z',
        contentBase64: '!!!BASE64_INVALIDO!!!',
      },
      {
        storageKey: 'valido.pdf',
        fileName: 'valido.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 4,
        sha256: '',
        savedAtIso: '2026-12-27T12:00:00.000Z',
        contentBase64: btoa('%PDF'),
      },
    ]);
    expect(restoredCount).toBe(1);
  });

  it('reforça travas de segurança e validações no accessStore e pdvStore', () => {
    const admin = {
      id: 'usr-admin-audit',
      nome: 'Admin Audit',
      email: 'admin@example.com',
      telefone: '11999990000',
      cargo: 'Admin',
      papelId: 'admin' as const,
      ativo: true,
      pinPdv: hashPin('1234'),
      comissaoPercent: 0,
      senhaHash: hashPasswordWithSalt('SenhaForte123'),
      demonstracao: false,
    };

    useAccessStore.setState({
      users: [admin],
      currentUserId: '',
      isAuthenticated: false,
      accessCorrupted: false,
    });

    // Não deve apagar usuários quando accessCorrupted === false
    useAccessStore.getState().resetAfterCorruption();
    expect(useAccessStore.getState().users.length).toBe(1);

    // Usuário não autenticado não pode cadastrar chave Pix nem alterar inatividade
    const blockedPix = useAccessStore.getState().addPixKey({
      tipo: 'email',
      chave: 'pix@example.com',
      descricao: 'Teste',
    });
    expect(blockedPix.ok).toBe(false);

    const prevInactivity = useAccessStore.getState().inactivityMinutes;
    useAccessStore.getState().setInactivityMinutes(99);
    expect(useAccessStore.getState().inactivityMinutes).toBe(prevInactivity);

    // Autenticado como admin: valida e-mail e limita comissão entre 0 e 100
    useAccessStore.setState({ currentUserId: admin.id, isAuthenticated: true });
    const badEmail = useAccessStore.getState().createUser({
      nome: 'Sem Email',
      email: 'invalido',
      telefone: '',
      cargo: 'Atendimento',
      papelId: 'atendimento',
      pinPdv: '5678',
      comissaoPercent: 150,
      senha: 'SenhaForte123',
    });
    expect(badEmail.ok).toBe(false);

    const okUser = useAccessStore.getState().createUser({
      nome: 'Colaboradora',
      email: 'colab@example.com',
      telefone: '',
      cargo: 'Atendimento',
      papelId: 'atendimento',
      pinPdv: '5678',
      comissaoPercent: 150,
      senha: 'SenhaForte123',
    });
    expect(okUser.ok).toBe(true);
    const created = useAccessStore.getState().users.find((u) => u.email === 'colab@example.com');
    expect(created?.comissaoPercent).toBe(100);

    // PDV rejeita pagamento negativo
    usePdvStore.getState().openRegister(10000, 'Operador');
    const badSale = usePdvStore.getState().completeSale({
      operador: 'Operador',
      vendedor: 'Operador',
      clienteNome: 'Cliente',
      itens: [
        {
          productId: 'avulso-1',
          codigo: 'AV-1',
          nome: 'Item Avulso',
          quantidade: 1,
          valorUnitarioCents: 5000,
          descontoCents: 0,
        },
      ],
      descontoGeralCents: 0,
      pagamentos: [
        { metodo: 'dinheiro', valorCents: 10000 },
        { metodo: 'pix', valorCents: -2000 },
      ],
    });
    expect(badSale.ok).toBe(false);
    usePdvStore.getState().resetDemoPdv();
  });

  it('ignora backups de treinamento ao recalcular lastBackupAtIso em deleteBackup', () => {
    const prevBackups = useBackupStore.getState().backups;
    const prevSettings = useBackupStore.getState().settings;
    try {
      useBackupStore.setState({
        backups: [
          {
            id: 'bk-train',
            fileName: 'train.zip',
            createdAtIso: '2026-12-27T12:00:00.000Z',
            createdAtLabel: '27/12/2026',
            reason: 'treinamento',
            isTrainingBackup: true,
            encrypted: false,
            schemaVersion: 3,
            appVersion: '1.30.8',
            sizeBytes: 100,
            sha256Prefix: 'abc',
            integrityOk: true,
            extraFolderSynced: false,
            storageMode: 'browser_legacy',
          },
          {
            id: 'bk-real',
            fileName: 'real.zip',
            createdAtIso: '2026-12-26T12:00:00.000Z',
            createdAtLabel: '26/12/2026',
            reason: 'manual',
            isTrainingBackup: false,
            encrypted: false,
            schemaVersion: 3,
            appVersion: '1.30.8',
            sizeBytes: 100,
            sha256Prefix: 'def',
            integrityOk: true,
            extraFolderSynced: false,
            storageMode: 'browser_legacy',
          },
          {
            id: 'bk-to-delete',
            fileName: 'del.zip',
            createdAtIso: '2026-12-25T12:00:00.000Z',
            createdAtLabel: '25/12/2026',
            reason: 'manual',
            isTrainingBackup: false,
            encrypted: false,
            schemaVersion: 3,
            appVersion: '1.30.8',
            sizeBytes: 100,
            sha256Prefix: 'ghi',
            integrityOk: true,
            extraFolderSynced: false,
            storageMode: 'browser_legacy',
          },
        ],
      });
      useBackupStore.getState().deleteBackup('bk-to-delete');
      expect(useBackupStore.getState().settings.lastBackupAtIso).toBe('2026-12-26T12:00:00.000Z');
    } finally {
      useBackupStore.setState({ backups: prevBackups, settings: prevSettings });
    }
  });

  it('mantém defesas estruturais no server.ts, electron/main.ts e electron/sqliteBridge.ts', () => {
    const serverSrc = fs.readFileSync('server.ts', 'utf-8');
    const electronMainSrc = fs.readFileSync('electron/main.ts', 'utf-8');
    const sqliteSrc = fs.readFileSync('electron/sqliteBridge.ts', 'utf-8');

    expect(serverSrc).toContain('isLoopbackHost(host)');
    expect(serverSrc).toContain("/^v\\d+\\.\\d+$/.test(rawApiVersion)");
    expect(electronMainSrc).toContain('isPathInsideApprovedBackupDir');
    expect(electronMainSrc).toContain('if (app.isPackaged)');
    expect(electronMainSrc).toContain('ALLOWED_ATTACHMENT_MIMES');
    expect(electronMainSrc).toContain('AbortSignal.timeout(15_000)');
    expect(sqliteSrc).toContain('realpathSync');
    expect(sqliteSrc).toContain('prevBackupPath');
  });

  it('recalcula preço automático em aditivo sem valor unitário e atualiza statusPagamento/status da locação', () => {
    const prevRentals = useRentalsStore.getState().rentals;
    const prevAddendums = useAdvancedRentalsStore.getState().addendums;
    const prevCatalog = useCatalogStore.getState().items;
    const prevAccess = useAccessStore.getState();

    try {
      const admin = {
        id: 'usr-admin-adt',
        nome: 'Admin Aditivo',
        email: 'admin-adt@example.com',
        telefone: '11999990000',
        cargo: 'Admin',
        papelId: 'admin' as const,
        ativo: true,
        pinPdv: hashPin('1234'),
        comissaoPercent: 0,
        senhaHash: hashPasswordWithSalt('SenhaForte123'),
        demonstracao: false,
      };
      useAccessStore.setState({ users: [admin], currentUserId: admin.id, isAuthenticated: true });
      useCatalogStore.setState({
        items: [
          {
            ...prevCatalog[0],
            id: 'prd-teste-adt',
            codigo: 'ADT-999',
            nome: 'Cadeira Teste Aditivo',
            tipo: 'locacao',
            status: 'ativo',
            estoqueTotal: 50,
            valorLocacaoCents: 2500,
            valorReposicaoCents: 10000,
            excluidoEm: null,
          },
        ],
      });

      const baseRental = {
        ...prevRentals[0],
        id: 'loc-teste-adt',
        numero: 'LOC-2026-9901',
        status: 'finalizada' as const,
        statusPagamento: 'pago' as const,
        totalCents: 10000,
        valorPagoCents: 10000,
        saldoCents: 0,
        sinalSugeridoCents: 5000,
        vencimentoSaldo: todayLocal(),
        dataRetirada: todayLocal(),
        dataEvento: todayLocal(),
        dataDevolucaoPrevista: todayLocal(),
        itens: [],
        pagamentos: [],
        historico: [],
      };
      useRentalsStore.setState({ rentals: [baseRental] });

      // Omitindo itemUnitCents: deve usar 2500 x 2 = 5000 centavos do catálogo
      const add = useAdvancedRentalsStore.getState().createAddendum(
        {
          rentalId: baseRental.id,
          tipo: 'acrescentar_item',
          descricao: 'Inclusão de cadeiras extras',
          itemProductId: 'prd-teste-adt',
          itemQtd: 2,
        },
        prevAccess.rentalRules,
        'Admin Aditivo'
      );

      expect(add).not.toBeNull();
      expect(add?.diferencaCents).toBe(5000);

      const updatedRental = useRentalsStore.getState().rentals.find((r) => r.id === baseRental.id);
      expect(updatedRental?.totalCents).toBe(15000);
      expect(updatedRental?.saldoCents).toBe(5000);
      expect(updatedRental?.statusPagamento).toBe('sinal_pago');
      expect(updatedRental?.status).toBe('devolvida');

      // recordPayment deve ignorar entradas NaN ou <= 0
      useRentalsStore.getState().recordPayment(
        baseRental.id,
        [
          {
            data: todayLocal(),
            valorCents: Number.NaN,
            liquidoCents: Number.NaN,
            metodo: 'pix',
            objetivo: 'saldo',
            referencia: 'Inválido',
          },
          {
            data: todayLocal(),
            valorCents: -500,
            liquidoCents: -500,
            metodo: 'pix',
            objetivo: 'saldo',
            referencia: 'Negativo',
          },
        ],
        'Admin Aditivo'
      );
      const afterInvalidPay = useRentalsStore.getState().rentals.find((r) => r.id === baseRental.id);
      expect(afterInvalidPay?.valorPagoCents).toBe(10000);
    } finally {
      useRentalsStore.setState({ rentals: prevRentals });
      useAdvancedRentalsStore.setState({ addendums: prevAddendums });
      useCatalogStore.setState({ items: prevCatalog });
      useAccessStore.setState({
        users: prevAccess.users,
        currentUserId: prevAccess.currentUserId,
        isAuthenticated: prevAccess.isAuthenticated,
      });
    }
  });

  it('valida datas em createQuote antes de criar OptionHold e restringe canAdminOverride a conflito de estoque', () => {
    const prevQuotes = useQuotesStore.getState().quotes;
    const prevHolds = useAdvancedRentalsStore.getState().optionHolds;
    const prevClosed = useAccountantStore.getState().closedMonths;
    const prevAccess = useAccessStore.getState();

    try {
      const admin = {
        id: 'usr-admin-orc',
        nome: 'Admin Orc',
        email: 'admin-orc@example.com',
        telefone: '11999990000',
        cargo: 'Admin',
        papelId: 'admin' as const,
        ativo: true,
        pinPdv: hashPin('1234'),
        comissaoPercent: 0,
        senhaHash: hashPasswordWithSalt('SenhaForte123'),
        demonstracao: false,
      };
      useAccessStore.setState({ users: [admin], currentUserId: admin.id, isAuthenticated: true });
      useAdvancedRentalsStore.setState({ optionHolds: [] });

      expect(() =>
        useQuotesStore.getState().createQuote({
          clienteId: 'cli-1',
          clienteNome: 'Cliente Teste',
          clienteTelefone: '11999990000',
          eventoTipo: 'Casamento',
          convidados: 50,
          localEvento: 'Salão',
          dataRetirada: '2026-12-20',
          dataEvento: '2026-12-21',
          dataDevolucaoPrevista: '2026-12-19',
          validadeAte: '2026-12-30',
          atendente: 'Admin Orc',
          itens: [
            {
              id: 'qi-x',
              productId: 'prd-cad-001',
              codigo: 'CAD-001',
              nome: 'Cadeira',
              tipo: 'produto',
              quantidade: 5,
              valorUnitarioCents: 1000,
              valorReposicaoCents: 5000,
            },
          ],
          freteCents: 0,
          descontoCents: 0,
          sinalPercent: 50,
          mostrarValorUnitario: true,
          observacoes: '',
          holdOption24h: true,
        })
      ).toThrow();
      expect(useAdvancedRentalsStore.getState().optionHolds.length).toBe(0);

      // Erro de competência fechada não deve sugerir canAdminOverride de estoque
      const q = useQuotesStore.getState().createQuote({
        clienteId: 'cli-1',
        clienteNome: 'Cliente Mês Fechado',
        clienteTelefone: '11999990000',
        eventoTipo: 'Casamento',
        convidados: 20,
        localEvento: 'Salão',
        dataRetirada: '2026-01-10',
        dataEvento: '2026-01-11',
        dataDevolucaoPrevista: '2026-01-12',
        validadeAte: '2099-12-30',
        atendente: 'Admin Orc',
        itens: [],
        freteCents: 0,
        descontoCents: 0,
        sinalPercent: 50,
        mostrarValorUnitario: true,
        observacoes: '',
      });

      useAccountantStore.setState({
        closedMonths: {
          '2026-01': {
            monthPrefix: '2026-01',
            closedAtIso: '2026-02-01T00:00:00.000Z',
            closedBy: 'Admin',
            note: 'Fechamento teste',
            receitaBrutaCents: 0,
            despesasTotaisCents: 0,
            resultadoLiquidoCents: 0,
          },
        },
      });
      const conv = useQuotesStore.getState().convertQuoteToRental(q.id, 'Admin Orc', {
        todayIso: '2026-01-05',
      });
      expect(conv.ok).toBe(false);
      expect(conv.canAdminOverride).toBe(false);
    } finally {
      useQuotesStore.setState({ quotes: prevQuotes });
      useAdvancedRentalsStore.setState({ optionHolds: prevHolds });
      useAccountantStore.setState({ closedMonths: prevClosed });
      useAccessStore.setState({
        users: prevAccess.users,
        currentUserId: prevAccess.currentUserId,
        isAuthenticated: prevAccess.isAuthenticated,
      });
    }
  });

  it('valida datas de calendário inválidas, sanitiza pedidos de compra, usa ano dinâmico no financeiro e isola stores no Modo Treinamento', async () => {
    const today = todayLocal();
    expect(normalizeToLocalDate('2026-02-30')).toBe(today);
    expect(normalizeToLocalDate('31/02/2026')).toBe(today);
    expect(normalizeToLocalDate('2026-02-28')).toBe('2026-02-28');

    const prevPurchases = usePurchaseStore.getState();
    const prevPayables = useFinanceStore.getState().payables;
    const prevBackups = useBackupStore.getState().backups;
    try {
      const order = usePurchaseStore.getState().createOrder({
        supplierNome: 'Fornecedor Teste',
        previsaoEntrega: '2027-03-10',
        freteCents: Number.NaN,
        descontoCents: 1000,
        itens: [
          {
            productId: 'p1',
            codigo: 'P1',
            nome: 'Vaso',
            quantidade: 3,
            custoUnitarioCents: 2000,
          },
        ],
      });
      expect(order.freteCents).toBe(0);
      expect(order.totalCents).toBe(5000);

      const payable = useFinanceStore.getState().createPayable({
        descricao: 'Compra 2027',
        categoria: 'Outros',
        centroCusto: 'Administrativo',
        vencimento: '2027-04-15',
        valorCents: 12000,
        recorrencia: 'unica',
        contaId: 'acc-banco',
        actorName: 'Admin',
      });
      expect(payable.codigo.startsWith('PAG-2027-')).toBe(true);

      // Verifica isolamento completo de Compras no Modo Treinamento (sem vazar pedidos reais)
      const memStorage = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => memStorage.get(k) ?? null,
        setItem: (k: string, v: string) => {
          memStorage.set(k, v);
        },
        removeItem: (k: string) => {
          memStorage.delete(k);
        },
      });
      useBackupStore.setState({
        backups: [
          {
            id: 'bk-file-train',
            fileName: 'pre-train.zip',
            createdAtIso: new Date().toISOString(),
            createdAtLabel: 'Hoje',
            reason: 'manual',
            isTrainingBackup: false,
            encrypted: false,
            schemaVersion: 3,
            appVersion: '1.30.8',
            sizeBytes: 1024,
            sha256Prefix: 'abcdef',
            integrityOk: true,
            extraFolderSynced: true,
            storageMode: 'file',
          },
        ],
      });

      const entered = await enterTrainingMode({
        fileBackupVerified: { backupId: 'bk-file-train', fileName: 'pre-train.zip' },
      });
      expect(entered.ok).toBe(true);
      expect(usePurchaseStore.getState().orders.length).toBe(0);
      await exitTrainingMode();
    } finally {
      vi.unstubAllGlobals();
      usePurchaseStore.setState({ orders: prevPurchases.orders, nextSeq: prevPurchases.nextSeq });
      useFinanceStore.setState({ payables: prevPayables });
      useBackupStore.setState({ backups: prevBackups });
    }
  });
});
