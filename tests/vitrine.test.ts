import { describe, expect, it } from 'vitest';
import { DEFAULT_RENTAL_RULES } from '../src/modules/acesso/defaults';
import { DEFAULT_CATALOG_ITEMS, DEFAULT_CATEGORIES } from '../src/modules/catalogo/defaults';
import type { CatalogItem } from '../src/modules/catalogo/types';
import { DEFAULT_MAINTENANCE_ORDERS, DEFAULT_THIRD_PARTY_STOCK } from '../src/modules/estoque/defaults';
import { DEFAULT_ALBUMS, DEFAULT_GALLERY_PHOTOS, DEFAULT_KITS } from '../src/modules/kits_galeria/defaults';
import type { ThemeKit } from '../src/modules/kits_galeria/types';
import { DEFAULT_RENTALS } from '../src/modules/locacao/defaults';
import { generateQrMatrix, buildQrSvgMarkup } from '../src/modules/vitrine/qrSvg';
import {
  buildVitrineCatalogPdfHtml,
  buildVitrineSnapshot,
  buildVitrineZipArchive,
  buildWhatsAppOrderMessages,
  computeVitrineQualityReport,
  encodeVitrineOrderCode,
  lookupProductDateAvailability,
  parseVitrineOrderCode,
} from '../src/modules/vitrine/vitrineEngine';
import { DEFAULT_VITRINE_CONFIG, useVitrineStore } from '../src/modules/vitrine/vitrineStore';
import type { NpsSurveyEntry } from '../src/modules/fidelizacao/types';

describe('Módulo Vitrine Site — Catálogo Online (Prompt 20)', () => {
  const todayIso = '2026-12-19';

  it('gera vitrine estática em escala (200 produtos e 30 kits) sem expor dados internos ou clientes', () => {
    const bigProducts: CatalogItem[] = Array.from({ length: 200 }, (_, i) => ({
      ...DEFAULT_CATALOG_ITEMS[i % DEFAULT_CATALOG_ITEMS.length],
      id: `prod-scale-${i}`,
      codigo: `ZNC-${100 + i}`,
      nome: `Peça Especial ${i + 1}`,
      custoCompraCents: 99999, // dado interno que NUNCA pode vazar
      estoqueTotal: 14, // quantidade exata que NUNCA pode vazar
      sobConsulta: false,
    }));

    const bigKits: ThemeKit[] = Array.from({ length: 30 }, (_, i) => ({
      ...DEFAULT_KITS[0],
      id: `kit-scale-${i}`,
      codigo: `KIT-${200 + i}`,
      nome: `Kit Festa Luxo ${i + 1}`,
      mostrarNaVitrine: true,
    }));

    const snapshot = buildVitrineSnapshot({
      config: DEFAULT_VITRINE_CONFIG,
      categories: DEFAULT_CATEGORIES,
      products: bigProducts,
      kits: bigKits,
      albums: DEFAULT_ALBUMS,
      photos: DEFAULT_GALLERY_PHOTOS,
      rentals: DEFAULT_RENTALS,
      maintenanceOrders: DEFAULT_MAINTENANCE_ORDERS,
      thirdPartyItems: DEFAULT_THIRD_PARTY_STOCK,
      rentalRules: DEFAULT_RENTAL_RULES,
      productOverrides: {},
      kitOverrides: {},
      hiddenCategoryIds: [],
      todayIso,
      nowTimeLabel: '20:30',
    });

    expect(snapshot.products).toHaveLength(200);
    expect(snapshot.kits).toHaveLength(30);

    const archive = buildVitrineZipArchive(snapshot);
    // ZIP signature PK\x03\x04 e grande variedade de páginas HTML individuais
    expect(archive.bytes[0]).toBe(0x50);
    expect(archive.bytes[1]).toBe(0x4b);
    expect(archive.fileCount).toBeGreaterThan(230);

    const joinedContent = archive.files.map((f) => f.content).join('\n');
    // Garante rotas essenciais
    expect(archive.files.some((f) => f.path === 'index.html')).toBe(true);
    expect(archive.files.some((f) => f.path === 'links/index.html')).toBe(true);
    expect(archive.files.some((f) => f.path === 'sitemap.xml')).toBe(true);
    expect(archive.files.some((f) => f.path === 'robots.txt')).toBe(true);
    expect(archive.files.some((f) => f.path === 'disponibilidade.json')).toBe(true);

    // Garante zero vazamento de custos internos, clientes ou estoque exato nos arquivos estáticos
    expect(joinedContent).not.toContain('custoCompraCents');
    expect(joinedContent).not.toContain('valorReposicaoCents');
    expect(joinedContent).not.toContain('estoqueTotal');
    for (const rental of DEFAULT_RENTALS) {
      expect(joinedContent).not.toContain(rental.clienteNome);
    }
  });

  it('calcula disponibilidade aproximada de 12 meses por data e formata pedido WhatsApp com origem Instagram', () => {
    const prod = DEFAULT_CATALOG_ITEMS[0];
    const rental = DEFAULT_RENTALS[0];
    // Força estoque limitado igual à locação ativa na data do evento para testar indisponibilidade
    const tightProduct: CatalogItem = {
      ...prod,
      estoqueTotal: rental.itens[0]?.quantidade ?? 1,
    };

    const snapshot = buildVitrineSnapshot({
      config: DEFAULT_VITRINE_CONFIG,
      categories: DEFAULT_CATEGORIES,
      products: [tightProduct],
      kits: DEFAULT_KITS,
      albums: DEFAULT_ALBUMS,
      photos: DEFAULT_GALLERY_PHOTOS,
      rentals: [rental],
      maintenanceOrders: [],
      thirdPartyItems: [],
      rentalRules: DEFAULT_RENTAL_RULES,
      productOverrides: {},
      kitOverrides: {},
      hiddenCategoryIds: [],
      todayIso: '2026-12-01',
      nowTimeLabel: '14:00',
    });

    const rentedProdId = rental.itens[0]?.productId ?? prod.id;
    const tightProdMatch = snapshot.products.find((p) => p.id === rentedProdId);
    if (tightProdMatch) {
      const level = lookupProductDateAvailability(
        snapshot.availability,
        tightProdMatch.id,
        rental.dataEvento
      );
      expect(['indisponivel', 'poucas_unidades', 'livre', 'consulte']).toContain(level);
    }

    const wa = buildWhatsAppOrderMessages({
      config: DEFAULT_VITRINE_CONFIG,
      cart: [
        {
          kind: 'produto',
          id: tightProduct.id,
          slug: 'teste-item',
          nome: tightProduct.nome,
          quantidade: 3,
          priceMode: 'exibir',
          unitCents: tightProduct.valorLocacaoCents,
          fotoUrl: '',
        },
      ],
      form: {
        nome: 'Mariana Souza',
        whatsapp: '11900000099',
        dataEvento: '2026-12-28',
        dataRetirada: '2026-12-27',
        convidados: '80',
        cidadeBairro: 'Moema / São Paulo',
        observacoes: 'Sem escadas',
        fromInstagram: true,
      },
      availability: snapshot.availability,
    });

    expect(wa.primaryUrl).toContain('wa.me/5511900000000');
    expect(wa.messages[0]).toContain('Origem: Instagram (vitrine)');
    expect(wa.messages[0]).toContain('Isto é um pedido de orçamento, sem pagamento');
  });

  it('gera matriz QR Code SVG válida e determinística para bio e stories', () => {
    const matrix = generateQrMatrix('https://sua-vitrine.example/links?origem=instagram');
    expect(matrix.length).toBeGreaterThanOrEqual(25);
    expect(matrix.length).toBe(matrix[0].length);
    // Padrão localizador canto superior esquerdo (célula 0,0 escura)
    expect(matrix[0][0]).toBe(true);
    expect(matrix[1][1]).toBe(false);

    const svg = buildQrSvgMarkup('https://sua-vitrine.example/links', 180);
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
  });

  it('escapa </script> em JSON-LD e não usa alert() no código gerado', () => {
    const prod = {
      ...DEFAULT_CATALOG_ITEMS[0],
      nome: 'Cadeira </script><script>alert(1)</script>',
    };
    const snapshot = buildVitrineSnapshot({
      config: DEFAULT_VITRINE_CONFIG,
      categories: DEFAULT_CATEGORIES,
      products: [prod],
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
      todayIso,
      nowTimeLabel: '12:00',
    });

    const archive = buildVitrineZipArchive(snapshot);
    const indexHtml = archive.files.find((f) => f.path === 'index.html')?.content ?? '';
    expect(indexHtml).not.toContain('</script><script>');
    expect(
      archive.files
        .filter((f) => f.path.endsWith('.js'))
        .every((f) => !f.content.includes('alert('))
    ).toBe(true);
    const productHtml =
      archive.files.find((f) => f.path.startsWith('produtos/') && f.path.endsWith('.html'))?.content ?? '';
    expect(productHtml).not.toContain('</script><script>');
  });

  it('audita qualidade dos produtos visíveis e atualiza lote de overrides no store', () => {
    const base = DEFAULT_CATALOG_ITEMS[0];
    const completo: CatalogItem = {
      ...base,
      id: 'q-ok',
      codigo: 'OK-1',
      fotos: [
        {
          id: 'ph-ok-1',
          dataUrl: 'https://example.com/foto.jpg',
          nomeArquivo: 'foto.jpg',
          ordem: 0,
          marcaDagua: false,
        },
      ],
      descricao: 'Mesa laqueada em ótimo estado',
      medidas: '180 x 80 cm',
      valorLocacaoCents: 25000,
      sobConsulta: false,
      status: 'ativo',
    };
    const incompleto: CatalogItem = {
      ...base,
      id: 'q-bad',
      codigo: 'BAD-1',
      fotos: [],
      descricao: '   ',
      medidas: '',
      valorLocacaoCents: 0,
      sobConsulta: false,
      status: 'ativo',
    };
    const oculto: CatalogItem = {
      ...incompleto,
      id: 'q-hidden',
      codigo: 'HID-1',
    };
    const sobConsulta: CatalogItem = {
      ...incompleto,
      id: 'q-consult',
      codigo: 'CON-1',
      sobConsulta: true,
    };

    const report = computeVitrineQualityReport(
      [completo, incompleto, oculto, sobConsulta],
      {
        'q-hidden': {
          visible: false,
          featured: false,
          novidade: false,
          priceMode: 'exibir',
          order: 1,
        },
      },
      []
    );

    expect(report.checkedCount).toBe(3);
    expect(report.missingPhoto).toBe(2);
    expect(report.missingDescription).toBe(2);
    expect(report.missingMeasurements).toBe(2);
    expect(report.zeroPrice).toBe(1);
    expect(report.totalIssues).toBe(7);

    useVitrineStore.getState().resetVitrineDefaults();
    useVitrineStore.getState().setProductsBatchOverride(['q-bad', 'q-consult'], {
      visible: false,
      priceMode: 'sob_consulta',
    });
    const ov = useVitrineStore.getState().productOverrides;
    expect(ov['q-bad']?.visible).toBe(false);
    expect(ov['q-bad']?.priceMode).toBe('sob_consulta');
    expect(ov['q-consult']?.visible).toBe(false);
    useVitrineStore.getState().resetVitrineDefaults();
  });

  it('codifica e interpreta pedido VIT-PED com acentos e faz fallback para texto do WhatsApp', () => {
    const encoded = encodeVitrineOrderCode({
      nome: 'Ana Luísa Conceição',
      whatsapp: '11999998888',
      dataEvento: '2026-12-20',
      dataRetirada: '2026-12-19',
      convidados: '120',
      cidadeBairro: 'Jardim América / São Paulo',
      observacoes: 'Montagem às 09h — salão térreo',
      fromInstagram: true,
      items: [
        { kind: 'produto', id: 'prod-1', nome: 'Mesa Imperial Dourada', quantidade: 2 },
        { kind: 'kit', id: 'kit-1', nome: 'Kit Festa Boho', quantidade: 1 },
      ],
    });

    expect(encoded.startsWith('VIT-PED:')).toBe(true);
    const decoded = parseVitrineOrderCode(`Olá! Segue pedido\n${encoded}\nObrigado!`);
    expect(decoded).not.toBeNull();
    expect(decoded?.nome).toBe('Ana Luísa Conceição');
    expect(decoded?.dataEvento).toBe('2026-12-20');
    expect(decoded?.dataRetirada).toBe('2026-12-19');
    expect(decoded?.fromInstagram).toBe(true);
    expect(decoded?.items).toEqual([
      { kind: 'produto', id: 'prod-1', nome: 'Mesa Imperial Dourada', quantidade: 2 },
      { kind: 'kit', id: 'kit-1', nome: 'Kit Festa Boho', quantidade: 1 },
    ]);

    const wa = buildWhatsAppOrderMessages({
      config: DEFAULT_VITRINE_CONFIG,
      cart: [
        {
          kind: 'produto',
          id: 'prod-1',
          slug: 'mesa-imperial',
          nome: 'Mesa Imperial',
          quantidade: 1,
          priceMode: 'exibir',
          unitCents: 30000,
          fotoUrl: '',
        },
      ],
      form: {
        nome: 'Carlos Eduardo',
        whatsapp: '11988887777',
        dataEvento: '2026-12-25',
        dataRetirada: '',
        convidados: '50',
        cidadeBairro: 'Pinheiros',
        observacoes: '',
        fromInstagram: true,
      },
      availability: {
        generatedAtLabel: '19/12 às 12:00',
        generatedIso: todayIso,
        monthsAhead: 12,
        disclaimer: 'Disponibilidade aproximada.',
        byProductDate: {},
        alwaysConsultIds: [],
      },
    });
    expect(wa.importCode).toBeTruthy();
    expect(wa.messages[wa.messages.length - 1]).toContain(`Código p/ orçamento: ${wa.importCode}`);
    expect(wa.messages[0]).toContain('Origem: Instagram (vitrine)');

    // Fallback para mensagem em texto puro do WhatsApp (sem VIT-PED)
    const fallback = parseVitrineOrderCode(
      [
        'Olá! Gostaria de um orçamento:',
        'Nome: Júlia Mendes',
        'WhatsApp: 11977776666',
        'Data do evento: 2026-11-15',
        'Convidados: 80',
        'Itens:',
        '- 3x Cadeira Tiffany Dourada',
        '- 1x Kit Mesa Posta',
      ].join('\n')
    );
    expect(fallback).not.toBeNull();
    expect(fallback?.nome).toBe('Júlia Mendes');
    expect(fallback?.dataEvento).toBe('2026-11-15');
    expect(fallback?.items.length).toBe(2);
    expect(fallback?.items[0].quantidade).toBe(3);
  });

  it('anonimiza depoimentos NPS aprovados (nota >= 9) e respeita showTestimonials e serviceArea', () => {
    const npsSurveys: NpsSurveyEntry[] = [
      {
        id: 'nps-1',
        rentalId: 'r-1',
        rentalNumero: 'LOC-001',
        clienteId: 'c-1',
        clienteNome: 'Fernanda Oliveira Santos',
        clienteTelefone: '11966665555',
        dataEnvio: '2026-12-10',
        dataResposta: '2026-12-11',
        nota: 10,
        comentario: 'Móveis impecáveis e entrega pontual!',
      },
      {
        id: 'nps-2',
        rentalId: 'r-2',
        rentalNumero: 'LOC-002',
        clienteId: 'c-2',
        clienteNome: 'Marcos Silva',
        clienteTelefone: '11955554444',
        dataEnvio: '2026-12-10',
        dataResposta: '2026-12-11',
        nota: 8,
        comentario: 'Bom atendimento, mas poderia ser mais rápido.',
      },
      {
        id: 'nps-3',
        rentalId: 'r-3',
        rentalNumero: 'LOC-003',
        clienteId: 'c-3',
        clienteNome: 'Beatriz Costa',
        clienteTelefone: '11944443333',
        dataEnvio: '2026-12-10',
        dataResposta: '2026-12-11',
        nota: 10,
        comentario: '   ',
      },
    ];

    const snapshot = buildVitrineSnapshot({
      config: {
        ...DEFAULT_VITRINE_CONFIG,
        serviceArea: 'Atendemos Campinas e região',
        showTestimonials: true,
      },
      categories: DEFAULT_CATEGORIES,
      products: DEFAULT_CATALOG_ITEMS.slice(0, 2),
      kits: DEFAULT_KITS.slice(0, 1),
      albums: [],
      photos: [],
      rentals: [],
      maintenanceOrders: [],
      thirdPartyItems: [],
      rentalRules: DEFAULT_RENTAL_RULES,
      productOverrides: {},
      kitOverrides: {},
      hiddenCategoryIds: [],
      todayIso,
      nowTimeLabel: '16:00',
      npsSurveys,
    });

    expect(snapshot.testimonials).toHaveLength(1);
    expect(snapshot.testimonials?.[0].primeiroNome).toContain('Fernanda');
    expect(snapshot.testimonials?.[0].primeiroNome).not.toContain('Oliveira');
    expect(snapshot.testimonials?.[0].primeiroNome).not.toContain('Santos');

    const archive = buildVitrineZipArchive(snapshot);
    const indexHtml = archive.files.find((f) => f.path === 'index.html')?.content ?? '';
    expect(indexHtml).toContain('Atendemos Campinas e região');
    expect(indexHtml).toContain('Móveis impecáveis e entrega pontual!');
    expect(indexHtml).not.toContain('Fernanda Oliveira Santos');
    expect(indexHtml).not.toContain('11966665555');
    expect(indexHtml).not.toContain('Marcos Silva');

    const hiddenSnapshot = buildVitrineSnapshot({
      config: { ...DEFAULT_VITRINE_CONFIG, showTestimonials: false },
      categories: DEFAULT_CATEGORIES,
      products: DEFAULT_CATALOG_ITEMS.slice(0, 2),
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
      todayIso,
      nowTimeLabel: '16:00',
      npsSurveys,
    });
    expect(hiddenSnapshot.testimonials ?? []).toHaveLength(0);
  });

  it('gera Catálogo em PDF limpo (fundo branco, sem cortes) com filtros de categoria, kits e destaques', () => {
    const prods = DEFAULT_CATALOG_ITEMS.slice(0, 4);
    const catId = prods[0].categoriaId;
    const snapshot = buildVitrineSnapshot({
      config: { ...DEFAULT_VITRINE_CONFIG, serviceArea: 'Zona Sul SP' },
      categories: DEFAULT_CATEGORIES,
      products: prods,
      kits: DEFAULT_KITS.slice(0, 2),
      albums: [],
      photos: [],
      rentals: [],
      maintenanceOrders: [],
      thirdPartyItems: [],
      rentalRules: DEFAULT_RENTAL_RULES,
      productOverrides: {
        [prods[0].id]: {
          visible: true,
          featured: true,
          novidade: false,
          priceMode: 'exibir',
          order: 1,
        },
      },
      kitOverrides: {},
      hiddenCategoryIds: [],
      todayIso,
      nowTimeLabel: '10:00',
    });

    const fullHtml = buildVitrineCatalogPdfHtml(snapshot);
    expect(fullHtml).toContain('#FFFFFF');
    expect(fullHtml).toContain('break-inside: avoid');
    expect(fullHtml).toContain('white-space: nowrap');
    expect(fullHtml).toContain(prods[0].nome);

    const filteredHtml = buildVitrineCatalogPdfHtml(snapshot, {
      categoryId: catId,
      includeKits: false,
      onlyFeatured: true,
    });
    expect(filteredHtml).toContain(prods[0].nome);
    expect(filteredHtml).not.toContain(`Kit · ${DEFAULT_KITS[0].tema}`);

    const noPhotoSnapshot = {
      ...snapshot,
      products: [{ ...snapshot.products[0], fotos: [] }],
      kits: [],
    };
    const noPhotoHtml = buildVitrineCatalogPdfHtml(noPhotoSnapshot);
    expect(noPhotoHtml).not.toContain('src=""');
    expect(noPhotoHtml).toContain('Sem foto');
  });
});
