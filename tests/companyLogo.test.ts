import { beforeEach, describe, expect, it } from 'vitest';
import {
  estimateDataUrlBytes,
  getSafeCompanyLogoUrl,
  isSafeCompanyLogoUrl,
  MAX_COMPANY_LOGO_BYTES,
} from '../src/shared/utils/companyLogo';
import { useAccessStore } from '../src/modules/acesso/accessStore';
import { DEFAULT_COMPANY_INFO, DEFAULT_RENTAL_RULES } from '../src/modules/acesso/defaults';
import {
  buildBackupZipBytes,
  decodeAndVerifyBackupEnvelope,
  encodeBackupEnvelope,
  extractSnapshotJsonFromStoredZip,
} from '../src/modules/backup/backupCryptoAndZip';
import { buildClientEventPortalHtml } from '../src/modules/checklists/checklistEngine';
import { DEFAULT_VITRINE_CONFIG, resolveVitrineConfigWithCompany } from '../src/modules/vitrine/vitrineStore';
import { buildVitrineSnapshot, generateStaticVitrineFiles } from '../src/modules/vitrine/vitrineEngine';
import type { RentalContract } from '../src/modules/locacao/types';

// PNG válido 1x1 pixel transparente
const TINY_VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function makeSampleRental(): RentalContract {
  return {
    id: 'rent-logo-test',
    numero: 'LOC-2026-9901',
    orcamentoOrigemId: null,
    clienteId: 'cli-1',
    clienteNome: 'Cliente Teste Logo',
    clienteTelefone: '(11) 90000-0000',
    eventoTipo: 'Casamento',
    convidados: 80,
    localEvento: 'Salão Exemplo',
    dataRetirada: '2026-11-10',
    horaRetirada: '09:00',
    dataEvento: '2026-11-11',
    horaEvento: '18:00',
    dataDevolucaoPrevista: '2026-11-12',
    horaDevolucao: '10:00',
    devolucaoAlteradaManualmente: false,
    modalidadeEntrega: 'retirada',
    enderecoEntrega: '',
    freteCents: 0,
    taxaMontagemCents: 0,
    descontoCents: 0,
    caucaoCents: 0,
    subtotalCents: 50000,
    totalCents: 50000,
    valorPagoCents: 25000,
    saldoCents: 25000,
    sinalPercent: 50,
    status: 'confirmada',
    responsavel: 'Responsável Exemplo',
    observacoes: '',
    itens: [],
    pagamentos: [],
    aditivos: [],
    criadoEmIso: '2026-10-01T10:00:00.000Z',
    atualizadoEmIso: '2026-10-01T10:00:00.000Z',
  } as unknown as RentalContract;
}

describe('Logo da empresa (validação segura, persistência, backup e documentos)', () => {
  beforeEach(() => {
    const mem = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true });
    useAccessStore.setState({
      company: {
        ...DEFAULT_COMPANY_INFO,
        nomeFantasia: 'Festas Exemplo',
        logoDataUrl: '',
      },
    });
  });

  it('valida apenas data URLs PNG/JPEG/WebP dentro do limite e bloqueia URLs perigosas', () => {
    expect(isSafeCompanyLogoUrl(TINY_VALID_PNG_DATA_URL)).toBe(true);
    expect(getSafeCompanyLogoUrl(TINY_VALID_PNG_DATA_URL)).toBe(TINY_VALID_PNG_DATA_URL);
    expect(estimateDataUrlBytes(TINY_VALID_PNG_DATA_URL)).toBeGreaterThan(0);

    expect(isSafeCompanyLogoUrl('')).toBe(false);
    expect(isSafeCompanyLogoUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeCompanyLogoUrl('https://evil.example/logo.png')).toBe(false);
    expect(isSafeCompanyLogoUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(
      isSafeCompanyLogoUrl(`${TINY_VALID_PNG_DATA_URL}" onerror="alert(1)`)
    ).toBe(false);

    const oversized = `data:image/png;base64,${'A'.repeat(MAX_COMPANY_LOGO_BYTES * 2)}`;
    expect(isSafeCompanyLogoUrl(oversized)).toBe(false);
  });

  it('salva a logo na store da empresa e preserva no backup e na restauração ZIP', async () => {
    const store = useAccessStore.getState();
    store.setCompany({ nomeFantasia: 'Festas da Ana', logoDataUrl: TINY_VALID_PNG_DATA_URL });
    store.persistNow();

    expect(useAccessStore.getState().company.logoDataUrl).toBe(TINY_VALID_PNG_DATA_URL);

    const rawAcesso = globalThis.localStorage.getItem('locadecora_acesso_v1') || '{}';
    const parsedAcesso = JSON.parse(rawAcesso);
    expect(parsedAcesso.company.logoDataUrl).toBe(TINY_VALID_PNG_DATA_URL);

    // Empacota em backup ZIP e restaura
    const snapshot = { locadecora_acesso_v1: parsedAcesso };
    const createdAtIso = '2026-10-01T10:00:00.000Z';
    const encoded = await encodeBackupEnvelope({
      data: snapshot,
      appVersion: '1.30.8',
      schemaVersion: 1,
      createdAtIso,
    });
    const zipBytes = buildBackupZipBytes({
      fileNameBase: 'backup-logo-test',
      envelopeJson: encoded.envelopeJson,
      appVersion: '1.30.8',
      schemaVersion: 1,
      createdAtIso,
    });

    const extractedJson = extractSnapshotJsonFromStoredZip(zipBytes);
    expect(extractedJson).toBeTruthy();
    const decoded = await decodeAndVerifyBackupEnvelope({
      envelopeJson: extractedJson!,
      currentSchemaVersion: 1,
    });
    expect(decoded.ok).toBe(true);
    const restoredCompany = (decoded.data?.locadecora_acesso_v1 as { company: { logoDataUrl?: string } })
      .company;
    expect(restoredCompany.logoDataUrl).toBe(TINY_VALID_PNG_DATA_URL);
  });

  it('gera checklist imprimível com logo quando cadastrada e em texto sem logo', () => {
    const rental = makeSampleRental();
    const baseOpts = {
      incluirValores: false,
      incluirReposicao: false,
      incluirFinanceiro: false,
      incluirPix: false,
      incluirRegras: false,
      incluirCuidados: false,
      incluirAssinatura: false,
      incluirChecklistCliente: false,
    };

    const htmlSemLogo = buildClientEventPortalHtml({
      rental,
      company: { ...DEFAULT_COMPANY_INFO, nomeFantasia: 'Festas da Ana', logoDataUrl: '' },
      rules: DEFAULT_RENTAL_RULES,
      clientItems: [],
      options: baseOpts,
    });
    expect(htmlSemLogo).toContain('<div class="brand">Festas da Ana</div>');
    expect(htmlSemLogo).not.toContain('class="brand-logo"');

    const htmlComLogo = buildClientEventPortalHtml({
      rental,
      company: {
        ...DEFAULT_COMPANY_INFO,
        nomeFantasia: 'Festas da Ana',
        logoDataUrl: TINY_VALID_PNG_DATA_URL,
      },
      rules: DEFAULT_RENTAL_RULES,
      clientItems: [],
      options: baseOpts,
    });
    expect(htmlComLogo).toContain(`class="brand-logo" src="${TINY_VALID_PNG_DATA_URL}"`);

    // URL maliciosa é ignorada com segurança e cai no texto
    const htmlInvalida = buildClientEventPortalHtml({
      rental,
      company: {
        ...DEFAULT_COMPANY_INFO,
        nomeFantasia: 'Festas da Ana',
        logoDataUrl: 'javascript:alert(1)',
      },
      rules: DEFAULT_RENTAL_RULES,
      clientItems: [],
      options: baseOpts,
    });
    expect(htmlInvalida).toContain('<div class="brand">Festas da Ana</div>');
    expect(htmlInvalida).not.toContain('javascript:');
  });

  it('propaga logo para a Vitrine estática e exibe texto quando não há logo', () => {
    const baseSnapInput = {
      categories: [],
      products: [],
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
      todayIso: '2026-10-01',
      nowTimeLabel: '10:00',
    };

    const resolvedSemLogo = resolveVitrineConfigWithCompany(DEFAULT_VITRINE_CONFIG, {
      ...DEFAULT_COMPANY_INFO,
      nomeFantasia: 'Festas da Ana',
      logoDataUrl: '',
    });
    const snapSemLogo = buildVitrineSnapshot({
      ...baseSnapInput,
      config: resolvedSemLogo,
    });
    const filesSemLogo = generateStaticVitrineFiles(snapSemLogo);
    const homeSemLogo = filesSemLogo.find((f) => f.path === 'index.html')?.content ?? '';
    expect(homeSemLogo).toContain('<a class="brand" href="/">Festas da Ana</a>');
    expect(homeSemLogo).not.toContain('class="brand-logo"');

    const resolvedComLogo = resolveVitrineConfigWithCompany(DEFAULT_VITRINE_CONFIG, {
      ...DEFAULT_COMPANY_INFO,
      nomeFantasia: 'Festas da Ana',
      logoDataUrl: TINY_VALID_PNG_DATA_URL,
    });
    const snapComLogo = buildVitrineSnapshot({
      ...baseSnapInput,
      config: resolvedComLogo,
    });
    const filesComLogo = generateStaticVitrineFiles(snapComLogo);
    const homeComLogo = filesComLogo.find((f) => f.path === 'index.html')?.content ?? '';
    expect(homeComLogo).toContain(`<img class="brand-logo" src="${TINY_VALID_PNG_DATA_URL}"`);
  });
});
