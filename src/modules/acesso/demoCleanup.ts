/**
 * Rotina Segura de Limpeza de Dados de Demonstração (Começar do Zero)
 * Remove SOMENTE registros comprovadamente de demonstração (marcados com demonstracao: true
 * ou com os IDs exatos dos dados de exemplo de fábrica). Na dúvida, preserva o registro.
 *
 * Sempre gera um backup completo antes de apagar qualquer registro; se o backup falhar
 * ou não puder ser gravado, a limpeza é cancelada sem alterar nenhum dado.
 *
 * Preserva integralmente:
 * - orçamentos, vendas/caixa do PDV, financeiro, compras, logística, checklists,
 *   patrimônio real, fechamentos contábeis, fidelização, logs de cobrança e histórico de WhatsApp reais;
 * - modelos de contrato, dados da empresa, regras da locação e usuário administrador atual.
 */
import { STORAGE_KEYS } from '../../config/storageKeys';
import { useCustomersStore } from '../clientes/customersStore';
import { useCatalogStore } from '../catalogo/catalogStore';
import type { CatalogCategory } from '../catalogo/types';
import { useRentalsStore } from '../locacao/rentalsStore';
import { useAdvancedRentalsStore } from '../locacao/advanced/advancedStore';
import { useKitsGalleryStore } from '../kits_galeria/kitsGalleryStore';
import { useContractsStore } from '../contratos/contractsStore';
import { useQuotesStore } from '../orcamentos/quotesStore';
import { useFinanceStore } from '../financeiro/financeStore';
import { useOperationStore } from '../operacao/operationStore';
import { useStockStore } from '../estoque/stockStore';
import { usePatrimonyAssetsStore } from '../patrimonio/internalAssetsStore';
import { useWhatsAppStore } from '../whatsapp/whatsappStore';
import { useLogisticsStore, LOGISTICS_STORAGE_KEY } from '../logistica/logisticsStore';
import { useAgendaStore } from '../agenda/agendaStore';
import { useChecklistsStore, CHECKLISTS_STORAGE_KEY } from '../checklists/checklistStore';
import { SALON_STORAGE_KEY, useSalonStore } from '../salao2d/salonStore';
import { ASSISTANT_STORAGE_KEY, useAssistantStore } from '../assistente/assistantStore';
import { LOYALTY_STORAGE_KEY, useLoyaltyStore } from '../fidelizacao/loyaltyStore';
import { FINANCE_GOALS_STORAGE_KEY, useFinanceGoalsStore } from '../financeiro/financeGoalsStore';
import { useVitrineStore } from '../vitrine/vitrineStore';
import { CALCULATOR_STORAGE_KEY, useCalculatorStore } from '../calculadora/calculatorStore';
import { useBackupStore } from '../backup/backupStore';
import { useAccessStore } from './accessStore';
import { useErrorStore } from '../erros/errorStore';
import { getRepository } from '../../data/repository';
import {
  canUseAnyPersistentStorage,
  flushDatabaseWrites,
  safeReadTextOrNull,
  safeWriteJson,
} from '../../shared/storage/safeLocalStorage';

// IDs exatos dos registros de exemplo de fábrica em módulos sem campo `demonstracao`
const DEMO_ADDENDUM_IDS = new Set(['adt-1']);
const DEMO_OPTION_HOLD_IDS = new Set(['opt-1']);
const DEMO_WAITLIST_IDS = new Set(['wl-1']);
const DEMO_QUOTE_IDS = new Set(['orc-1', 'orc-2']);
const DEMO_MANUAL_RECEIVABLE_IDS = new Set(['rec-man-001']);
const DEMO_DEPOSIT_IDS = new Set(['cau-001']);
const DEMO_PAYABLE_IDS = new Set([
  'pag-001',
  'pag-002',
  'pag-003',
  'pag-004',
  'pag-005',
  'pag-006',
]);
const DEMO_STOCK_ALLOCATION_IDS = new Set(['al-1', 'al-2', 'al-3', 'al-4', 'al-5', 'al-6']);
const DEMO_ON_STREET_IDS = new Set(['rua-1', 'rua-2', 'rua-3']);
const DEMO_STOCK_MOVEMENT_IDS = new Set(['smv-1', 'smv-2', 'smv-3', 'smv-4']);
const DEMO_MAINTENANCE_ORDER_IDS = new Set(['os-1', 'os-2']);
const DEMO_CYCLIC_SCHEDULE_IDS = new Set(['cyc-1', 'cyc-2']);
const DEMO_LOST_DEMAND_IDS = new Set(['ld-1']);
const DEMO_REPLENISHMENT_IDS = new Set(['rep-1', 'rep-2']);
const DEMO_THIRD_PARTY_IDS = new Set(['tp-1']);
const DEMO_WA_QUEUE_IDS = new Set(['wa-q1', 'wa-q2', 'wa-q3', 'wa-q4']);
const DEMO_WA_FUNNEL_IDS = new Set(['fn-1', 'fn-2', 'fn-3', 'fn-4']);
const DEMO_WA_NOTE_IDS = new Set(['nt-1']);
const DEMO_AGENDA_CUSTOM_IDS = new Set(['ag-c1']);
const DEMO_TRASH_IDS = new Set(['tr-1']);
const DEMO_VENUE_IDS = new Set(['ven-1', 'ven-2', 'ven-3']);
const DEMO_DAMAGE_RULE_IDS = new Set(['dr-1', 'dr-2', 'dr-3', 'dr-4', 'dr-5']);
const DEMO_SUPPLIER_IDS = new Set(['forn-001', 'forn-002', 'forn-003']);
const DEMO_LOCATION_IDS = new Set(['loc-1', 'loc-2', 'loc-3', 'loc-4']);
const DEMO_LOGISTICS_VEHICLE_IDS = new Set(['veh-fiorino', 'veh-van', 'veh-caminhao']);
const DEMO_VEHICLE_PLATES = new Set(['ABC-1D23', 'XYZ-4E56', 'GHI-7J89']);
const DEMO_TEAM_NAMES = new Set([
  'Responsável Exemplo',
  'Carlos Lima',
  'Marcos Alves',
  'Ana Paula',
  'Lucas Ferreira',
]);

export interface DemoCleanupPreviewItem {
  label: string;
  count: number;
}

export interface DemoCleanupPreview {
  clientes: number;
  produtos: number;
  categorias: number;
  locacoes: number;
  locacaoAvancada: number;
  kits: number;
  albuns: number;
  contratos: number;
  orcamentos: number;
  financeiro: number;
  fornecedores?: number;
  veiculos?: number;
  locaisEvento?: number;
  locaisEstoque?: number;
  tabelaDanos?: number;
  saldosIniciaisDemo?: number;
  etapasOperacao?: number;
  fidelizacao?: number;
  metasFinanceiras?: number;
  assistente?: number;
  calculadora?: number;
  vitrine?: number;
  estoque: number;
  patrimonio?: number;
  operacao: number;
  whatsapp: number;
  agenda: number;
  checklists: number;
  salao2d: number;
  usuarios: number;
  lixeira: number;
  total: number;
  items: DemoCleanupPreviewItem[];
}

export interface PurgeResult {
  clientesRemovidos: number;
  produtosRemovidos: number;
  locacoesRemovidas: number;
  kitsRemovidos: number;
  contratosRemovidos: number;
  bancoRegistrosRemovidos: number;
  orcamentosRemovidos: number;
  financeiroRemovidos: number;
  fornecedoresRemovidos?: number;
  locaisEventoRemovidos?: number;
  veiculosRemovidos?: number;
  estoqueRemovidos: number;
  patrimonioRemovidos?: number;
  whatsappRemovidos: number;
  agendaRemovidos: number;
  calculadoraRemovidos?: number;
  locacaoAvancadaRemovidos: number;
  backupId?: string;
}

function isDemoByIdOrFlag(
  record: { id: string; demonstracao?: boolean },
  demoIds: ReadonlySet<string>
): boolean {
  return record.demonstracao === true || demoIds.has(record.id);
}

function writeStorageJson(key: string, value: unknown): void {
  safeWriteJson(key, value);
}

function computeDemoPartitions() {
  const customers = useCustomersStore.getState().customers;
  const realCustomers = customers.filter((c) => c.demonstracao !== true);
  const removedDemoCustomerIds = new Set(
    customers.filter((c) => c.demonstracao === true).map((c) => c.id)
  );
  const removedDemoCustomerNames = new Set(
    customers
      .filter((c) => c.demonstracao === true)
      .map((c) => c.nome.trim().toLowerCase())
      .filter(Boolean)
  );

  const catalogStore = useCatalogStore.getState();
  const realItems = catalogStore.items.filter((i) => i.demonstracao !== true);
  const removedDemoProductIds = new Set(
    catalogStore.items.filter((i) => i.demonstracao === true).map((i) => i.id)
  );
  const realCategories = catalogStore.categories.filter((cat) => cat.demonstracao !== true);
  const removedDemoCategoryIds = new Set(
    catalogStore.categories.filter((cat) => cat.demonstracao === true).map((cat) => cat.id)
  );

  const rentals = useRentalsStore.getState().rentals;
  const realRentals = rentals.filter((r) => r.demonstracao !== true);
  const removedDemoRentalIds = new Set(
    rentals.filter((r) => r.demonstracao === true).map((r) => r.id)
  );

  const advStore = useAdvancedRentalsStore.getState();
  const realAddendums = advStore.addendums.filter((a) => !isDemoByIdOrFlag(a, DEMO_ADDENDUM_IDS));
  const realOptionHolds = advStore.optionHolds.filter(
    (o) => !isDemoByIdOrFlag(o, DEMO_OPTION_HOLD_IDS)
  );
  const realWaitlist = advStore.waitlist.filter((w) => !isDemoByIdOrFlag(w, DEMO_WAITLIST_IDS));
  const realVenues = advStore.venues.filter((v) => !isDemoByIdOrFlag(v, DEMO_VENUE_IDS));
  const realDamageRules = advStore.damageRules.filter((d) => !isDemoByIdOrFlag(d, DEMO_DAMAGE_RULE_IDS));

  const kitsStore = useKitsGalleryStore.getState();
  const realKits = kitsStore.kits.filter((k) => k.demonstracao !== true);
  const removedDemoKitIds = new Set(
    kitsStore.kits.filter((k) => k.demonstracao === true).map((k) => k.id)
  );
  const realAlbums = kitsStore.albums.filter((a) => a.demonstracao !== true);
  const removedDemoAlbumIds = new Set(
    kitsStore.albums.filter((a) => a.demonstracao === true).map((a) => a.id)
  );
  const realPhotos = kitsStore.photos.filter((p) => !removedDemoAlbumIds.has(p.albumId));

  const contractsStore = useContractsStore.getState();
  const realContracts = contractsStore.contracts.filter((c) => c.demonstracao !== true);

  const quotes = useQuotesStore.getState().quotes;
  const realQuotes = quotes.filter((q) => !isDemoByIdOrFlag(q, DEMO_QUOTE_IDS));

  const isDemoReceivableKey = (recId: string): boolean => {
    if (DEMO_MANUAL_RECEIVABLE_IDS.has(recId)) return true;
    for (const rid of removedDemoRentalIds) {
      if (
        recId === `rec-sin-${rid}` ||
        recId === `rec-sal-${rid}` ||
        recId === `rec-dan-${rid}` ||
        recId.startsWith(`rec-dan-${rid}-`)
      ) {
        return true;
      }
    }
    for (const aid of DEMO_ADDENDUM_IDS) {
      if (recId === `rec-adt-${aid}`) return true;
    }
    return false;
  };

  const finStore = useFinanceStore.getState();
  const realManualReceivables = finStore.manualReceivables.filter(
    (r) => !isDemoByIdOrFlag(r, DEMO_MANUAL_RECEIVABLE_IDS)
  );
  const realDeposits = finStore.deposits.filter(
    (d) => !isDemoByIdOrFlag(d, DEMO_DEPOSIT_IDS) && !removedDemoRentalIds.has(d.rentalId)
  );
  const realPayables = finStore.payables.filter((p) => !isDemoByIdOrFlag(p, DEMO_PAYABLE_IDS));
  const realSuppliers = finStore.suppliers.filter((s) => !isDemoByIdOrFlag(s, DEMO_SUPPLIER_IDS));
  const cleanedAccounts = finStore.accounts.map((acc) => ({
    ...acc,
    saldoInicialCents: 0,
    bancoOuInstituicao:
      acc.bancoOuInstituicao === 'Banco Exemplo · Ag 0001' ? '' : acc.bancoOuInstituicao,
  }));
  const demoAccountsWithBalanceCount = finStore.accounts.filter(
    (acc) => acc.saldoInicialCents > 0 || acc.bancoOuInstituicao === 'Banco Exemplo · Ag 0001'
  ).length;
  const nextLinkedOverrides: typeof finStore.linkedOverrides = {};
  let removedLinkedOverridesCount = 0;
  for (const [recId, override] of Object.entries(finStore.linkedOverrides)) {
    if (isDemoReceivableKey(recId)) {
      removedLinkedOverridesCount += 1;
    } else {
      nextLinkedOverrides[recId] = override;
    }
  }

  const goalsStore = useFinanceGoalsStore.getState();
  const isDemoDefaultGoal =
    Object.keys(goalsStore.monthlyGoalCentsByMonth).length === 0 &&
    goalsStore.defaultMonthlyGoalCents === 3500000;
  const nextDefaultGoalCents = isDemoDefaultGoal ? 0 : goalsStore.defaultMonthlyGoalCents;
  const nextCollectionLogs: typeof goalsStore.collectionLogs = {};
  let removedCollectionLogsCount = 0;
  for (const [recId, log] of Object.entries(goalsStore.collectionLogs)) {
    if (isDemoReceivableKey(recId)) {
      removedCollectionLogsCount += 1;
    } else {
      nextCollectionLogs[recId] = log;
    }
  }

  const stockStore = useStockStore.getState();
  const realAllocations = stockStore.allocations.filter(
    (a) => !isDemoByIdOrFlag(a, DEMO_STOCK_ALLOCATION_IDS)
  );
  const realOnStreet = stockStore.onStreet.filter((o) => !isDemoByIdOrFlag(o, DEMO_ON_STREET_IDS));
  const realMovements = stockStore.movements.filter(
    (m) => !isDemoByIdOrFlag(m, DEMO_STOCK_MOVEMENT_IDS)
  );
  const realMaintenanceOrders = stockStore.maintenanceOrders.filter(
    (m) => !isDemoByIdOrFlag(m, DEMO_MAINTENANCE_ORDER_IDS)
  );
  const realCyclicSchedules = stockStore.cyclicSchedules.filter(
    (c) => !isDemoByIdOrFlag(c, DEMO_CYCLIC_SCHEDULE_IDS)
  );
  const realLostDemands = stockStore.lostDemands.filter(
    (l) => !isDemoByIdOrFlag(l, DEMO_LOST_DEMAND_IDS)
  );
  const realReplenishments = stockStore.replenishments.filter(
    (r) => !isDemoByIdOrFlag(r, DEMO_REPLENISHMENT_IDS)
  );
  const realThirdPartyItems = stockStore.thirdPartyItems.filter(
    (t) => !isDemoByIdOrFlag(t, DEMO_THIRD_PARTY_IDS)
  );
  const realLocations = stockStore.locations.filter((l) => !isDemoByIdOrFlag(l, DEMO_LOCATION_IDS));

  const patrimonyStore = usePatrimonyAssetsStore.getState();
  const realInternalAssets = patrimonyStore.assets.filter((a) => a.demonstracao !== true);

  const logisticsStore = useLogisticsStore.getState();
  const realVehicles = logisticsStore.vehicles.filter(
    (v) => !isDemoByIdOrFlag(v, DEMO_LOGISTICS_VEHICLE_IDS)
  );

  const accessSnapshot = useAccessStore.getState();
  const activeUserName = (
    accessSnapshot.users.find((u) => u.id === accessSnapshot.currentUserId) ??
    accessSnapshot.users[0]
  )?.nome.trim();
  const removedDemoUserNames = new Set(
    accessSnapshot.users
      .filter((u) => u.demonstracao === true && u.nome.trim() !== activeUserName)
      .map((u) => u.nome.trim())
  );
  const isDemoTeamMemberName = (name: string): boolean => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    if (trimmed === activeUserName) return false;
    return DEMO_TEAM_NAMES.has(trimmed) || removedDemoUserNames.has(trimmed);
  };
  const isDemoVehicleLabel = (label: string): boolean => {
    const upper = label.toUpperCase();
    for (const plate of DEMO_VEHICLE_PLATES) {
      if (upper.includes(plate)) return true;
    }
    return false;
  };
  const opStore = useOperationStore.getState();
  const isFactoryDemoDailyStep = (s: (typeof opStore.dailySteps)[number]): boolean => {
    if (isDemoTeamMemberName(s.responsavel)) return true;
    if (s.id === 'step-1' && s.iniciadoEm === '07:30' && s.concluidoEm === '07:45') return true;
    if (s.id === 'step-2' && s.iniciadoEm === '08:25' && s.concluidoEm === '09:15') return true;
    if (s.id === 'step-3' && s.iniciadoEm === '09:35' && s.status === 'em_andamento') return true;
    return false;
  };
  const nextCardsByRentalId: typeof opStore.cardsByRentalId = {};
  let removedOpCards = 0;
  let sanitizedOpCardRefs = 0;
  for (const [rentalId, card] of Object.entries(opStore.cardsByRentalId)) {
    if (removedDemoRentalIds.has(rentalId)) {
      removedOpCards += 1;
    } else {
      const nextResp = isDemoTeamMemberName(card.responsavel) ? '' : card.responsavel;
      const nextMotorista = isDemoTeamMemberName(card.motorista) ? '' : card.motorista;
      const nextSeparador = isDemoTeamMemberName(card.separador) ? '' : card.separador;
      const nextConferente = isDemoTeamMemberName(card.conferente) ? '' : card.conferente;
      const nextVeiculo = isDemoVehicleLabel(card.veiculo) ? '' : card.veiculo;
      const changed =
        nextResp !== card.responsavel ||
        nextMotorista !== card.motorista ||
        nextSeparador !== card.separador ||
        nextConferente !== card.conferente ||
        nextVeiculo !== card.veiculo;
      if (changed) sanitizedOpCardRefs += 1;
      nextCardsByRentalId[rentalId] = changed
        ? {
            ...card,
            responsavel: nextResp,
            motorista: nextMotorista,
            separador: nextSeparador,
            conferente: nextConferente,
            veiculo: nextVeiculo,
          }
        : card;
    }
  }
  const cleanedDailySteps = opStore.dailySteps.map((s) =>
    isFactoryDemoDailyStep(s)
      ? {
          ...s,
          responsavel: '',
          status: 'pendente' as const,
          justificativaPulo: undefined,
          iniciadoEm: undefined,
          concluidoEm: undefined,
        }
      : s
  );
  const demoDailyStepsCount = opStore.dailySteps.filter(isFactoryDemoDailyStep).length;

  const waStore = useWhatsAppStore.getState();
  const realWaQueue = waStore.queue.filter((q) => !isDemoByIdOrFlag(q, DEMO_WA_QUEUE_IDS));
  const realWaFunnel = waStore.funnel.filter((f) => !isDemoByIdOrFlag(f, DEMO_WA_FUNNEL_IDS));
  const realWaNotes = waStore.notes.filter((n) => !isDemoByIdOrFlag(n, DEMO_WA_NOTE_IDS));
  const isDemoWaPhone = waStore.businessPhone === '(11) 90000-0000';
  const cleanedBusinessPhone = isDemoWaPhone ? '' : waStore.businessPhone;

  const agendaStore = useAgendaStore.getState();
  const realCustomEntries = agendaStore.customEntries.filter(
    (e) => !isDemoByIdOrFlag(e, DEMO_AGENDA_CUSTOM_IDS)
  );

  const checklistStore = useChecklistsStore.getState();
  const nextProgressByRentalId: typeof checklistStore.progressByRentalId = {};
  let removedChecklists = 0;
  for (const [rentalId, progress] of Object.entries(checklistStore.progressByRentalId)) {
    if (removedDemoRentalIds.has(rentalId)) {
      removedChecklists += 1;
    } else {
      nextProgressByRentalId[rentalId] = progress;
    }
  }

  const salonStore = useSalonStore.getState();
  const realSalons = salonStore.layouts.filter((l) => l.demonstracao !== true);

  const loyaltyStore = useLoyaltyStore.getState();
  const realCoupons = loyaltyStore.coupons.filter(
    (c) => c.id !== 'cpn-retorno50' && (c as { demonstracao?: boolean }).demonstracao !== true
  );
  const realSurveys = loyaltyStore.surveys.filter(
    (s) =>
      (s as { demonstracao?: boolean }).demonstracao !== true &&
      !removedDemoRentalIds.has(s.rentalId) &&
      !removedDemoCustomerIds.has(s.clienteId)
  );
  const realAdjustments = loyaltyStore.adjustments.filter(
    (a) =>
      (a as { demonstracao?: boolean }).demonstracao !== true &&
      !removedDemoCustomerIds.has(a.clienteId)
  );

  const assistantStore = useAssistantStore.getState();
  const isDemoWeeklyTarget = assistantStore.weeklyTargetCents === 600_000;
  const nextWeeklyTargetCents = isDemoWeeklyTarget ? 0 : assistantStore.weeklyTargetCents;

  const calculatorStore = useCalculatorStore.getState();
  const realCalculatorSaved = calculatorStore.saved.filter((sim) => {
    const customerKey = sim.clienteNome.trim().toLowerCase();
    if (customerKey && removedDemoCustomerNames.has(customerKey)) return false;
    const linksDemoProduct = Object.values(sim.overridesProductId).some((pid) =>
      removedDemoProductIds.has(pid)
    );
    return !linksDemoProduct;
  });

  const vitrineStore = useVitrineStore.getState();
  const isDemoVitrinePhone = vitrineStore.config.whatsappNumber === '5511900000000';
  const isDemoVitrineUrl = vitrineStore.config.publishedUrl === 'https://sua-vitrine.example';
  const cleanedVitrineWhatsapp = isDemoVitrinePhone ? '' : vitrineStore.config.whatsappNumber;
  const cleanedVitrinePublishedUrl = isDemoVitrineUrl ? '' : vitrineStore.config.publishedUrl;
  const cleanedVitrinePublishedAt = isDemoVitrineUrl ? null : vitrineStore.config.lastPublishedAt;
  const cleanedVitrinePublishedHash = isDemoVitrineUrl ? null : vitrineStore.config.lastPublishedHash;
  const nextVitrineProductOverrides: typeof vitrineStore.productOverrides = {};
  let removedVitrineOverridesCount = 0;
  for (const [id, ov] of Object.entries(vitrineStore.productOverrides)) {
    if (removedDemoProductIds.has(id)) {
      removedVitrineOverridesCount += 1;
    } else {
      nextVitrineProductOverrides[id] = ov;
    }
  }
  const nextVitrineKitOverrides: typeof vitrineStore.kitOverrides = {};
  for (const [id, ov] of Object.entries(vitrineStore.kitOverrides)) {
    if (removedDemoKitIds.has(id)) {
      removedVitrineOverridesCount += 1;
    } else {
      nextVitrineKitOverrides[id] = ov;
    }
  }
  const nextVitrineHiddenCats = vitrineStore.hiddenCategoryIds.filter(
    (id) => !removedDemoCategoryIds.has(id)
  );
  const removedVitrineHiddenCount =
    vitrineStore.hiddenCategoryIds.length - nextVitrineHiddenCats.length;

  const accessStore = useAccessStore.getState();
  const activeUser =
    accessStore.users.find((u) => u.id === accessStore.currentUserId) ?? accessStore.users[0];
  const removableUsersCount = accessStore.users.filter(
    (u) => u.demonstracao === true && u.id !== activeUser?.id
  ).length;
  const realUsers = accessStore.users.filter(
    (u) => u.demonstracao !== true && u.id !== activeUser?.id
  );
  const realTrash = accessStore.trashItems.filter((t) => !DEMO_TRASH_IDS.has(t.id));

  return {
    customers,
    realCustomers,
    removedDemoCustomerIds,
    catalogStore,
    realItems,
    removedDemoProductIds,
    realCategories,
    removedDemoCategoryIds,
    rentals,
    realRentals,
    removedDemoRentalIds,
    advStore,
    realAddendums,
    realOptionHolds,
    realWaitlist,
    realVenues,
    realDamageRules,
    kitsStore,
    realKits,
    removedDemoKitIds,
    realAlbums,
    realPhotos,
    contractsStore,
    realContracts,
    quotes,
    realQuotes,
    finStore,
    realManualReceivables,
    realDeposits,
    realPayables,
    realSuppliers,
    cleanedAccounts,
    demoAccountsWithBalanceCount,
    nextLinkedOverrides,
    removedLinkedOverridesCount,
    goalsStore,
    isDemoDefaultGoal,
    nextDefaultGoalCents,
    nextCollectionLogs,
    removedCollectionLogsCount,
    stockStore,
    patrimonyStore,
    realInternalAssets,
    realAllocations,
    realOnStreet,
    realMovements,
    realMaintenanceOrders,
    realCyclicSchedules,
    realLostDemands,
    realReplenishments,
    realThirdPartyItems,
    realLocations,
    logisticsStore,
    realVehicles,
    opStore,
    nextCardsByRentalId,
    removedOpCards,
    sanitizedOpCardRefs,
    cleanedDailySteps,
    demoDailyStepsCount,
    waStore,
    realWaQueue,
    realWaFunnel,
    realWaNotes,
    cleanedBusinessPhone,
    isDemoWaPhone,
    agendaStore,
    realCustomEntries,
    checklistStore,
    nextProgressByRentalId,
    removedChecklists,
    salonStore,
    realSalons,
    loyaltyStore,
    realCoupons,
    realSurveys,
    realAdjustments,
    assistantStore,
    isDemoWeeklyTarget,
    nextWeeklyTargetCents,
    calculatorStore,
    realCalculatorSaved,
    vitrineStore,
    isDemoVitrinePhone,
    isDemoVitrineUrl,
    cleanedVitrineWhatsapp,
    cleanedVitrinePublishedUrl,
    cleanedVitrinePublishedAt,
    cleanedVitrinePublishedHash,
    nextVitrineProductOverrides,
    nextVitrineKitOverrides,
    nextVitrineHiddenCats,
    removedVitrineOverridesCount,
    removedVitrineHiddenCount,
    accessStore,
    activeUser,
    removableUsersCount,
    realUsers,
    realTrash,
  };
}

/**
 * Calcula quantos registros de cada tipo serão removidos pela limpeza de demonstração.
 */
export function previewDemoCleanup(): DemoCleanupPreview {
  const p = computeDemoPartitions();

  const clientes = p.customers.length - p.realCustomers.length;
  const produtos = p.catalogStore.items.length - p.realItems.length;
  const categorias = p.catalogStore.categories.length - p.realCategories.length;
  const locacoes = p.rentals.length - p.realRentals.length;
  const locacaoAvancada =
    p.advStore.addendums.length -
    p.realAddendums.length +
    (p.advStore.optionHolds.length - p.realOptionHolds.length) +
    (p.advStore.waitlist.length - p.realWaitlist.length);
  const locaisEvento = p.advStore.venues.length - p.realVenues.length;
  const tabelaDanos = p.advStore.damageRules.length - p.realDamageRules.length;
  const kits = p.kitsStore.kits.length - p.realKits.length;
  const albuns = p.kitsStore.albums.length - p.realAlbums.length;
  const contratos = p.contractsStore.contracts.length - p.realContracts.length;
  const orcamentos = p.quotes.length - p.realQuotes.length;
  const financeiro =
    p.finStore.manualReceivables.length -
    p.realManualReceivables.length +
    (p.finStore.deposits.length - p.realDeposits.length) +
    (p.finStore.payables.length - p.realPayables.length);
  const fornecedores = p.finStore.suppliers.length - p.realSuppliers.length;
  const saldosIniciaisDemo = p.demoAccountsWithBalanceCount;
  const estoque =
    p.stockStore.allocations.length -
    p.realAllocations.length +
    (p.stockStore.onStreet.length - p.realOnStreet.length) +
    (p.stockStore.movements.length - p.realMovements.length) +
    (p.stockStore.maintenanceOrders.length - p.realMaintenanceOrders.length) +
    (p.stockStore.cyclicSchedules.length - p.realCyclicSchedules.length) +
    (p.stockStore.lostDemands.length - p.realLostDemands.length) +
    (p.stockStore.replenishments.length - p.realReplenishments.length) +
    (p.stockStore.thirdPartyItems.length - p.realThirdPartyItems.length);
  const locaisEstoque = p.stockStore.locations.length - p.realLocations.length;
  const patrimonio = p.patrimonyStore.assets.length - p.realInternalAssets.length;
  const veiculos = p.logisticsStore.vehicles.length - p.realVehicles.length;
  const operacao = p.removedOpCards + p.sanitizedOpCardRefs;
  const etapasOperacao = p.demoDailyStepsCount;
  const whatsapp =
    p.waStore.queue.length -
    p.realWaQueue.length +
    (p.waStore.funnel.length - p.realWaFunnel.length) +
    (p.waStore.notes.length - p.realWaNotes.length) +
    (p.isDemoWaPhone ? 1 : 0);
  const agenda = p.agendaStore.customEntries.length - p.realCustomEntries.length;
  const checklists = p.removedChecklists;
  const salao2d = p.salonStore.layouts.length - p.realSalons.length;
  const fidelizacao =
    p.loyaltyStore.coupons.length -
    p.realCoupons.length +
    (p.loyaltyStore.surveys.length - p.realSurveys.length) +
    (p.loyaltyStore.adjustments.length - p.realAdjustments.length);
  const metasFinanceiras = (p.isDemoDefaultGoal ? 1 : 0) + p.removedCollectionLogsCount;
  const assistente = p.isDemoWeeklyTarget ? 1 : 0;
  const calculadora = p.calculatorStore.saved.length - p.realCalculatorSaved.length;
  const vitrine =
    (p.isDemoVitrinePhone ? 1 : 0) +
    (p.isDemoVitrineUrl ? 1 : 0) +
    p.removedVitrineOverridesCount +
    p.removedVitrineHiddenCount;
  const usuarios = p.removableUsersCount;
  const lixeira = p.accessStore.trashItems.length - p.realTrash.length;

  const rawItems: DemoCleanupPreviewItem[] = [
    { label: 'Clientes de exemplo', count: clientes },
    { label: 'Produtos de exemplo', count: produtos },
    { label: 'Categorias de exemplo', count: categorias },
    { label: 'Locações de exemplo', count: locacoes },
    { label: 'Aditivos / reservas / espera de exemplo', count: locacaoAvancada },
    { label: 'Locais de eventos de exemplo', count: locaisEvento },
    { label: 'Regras de avaria de exemplo', count: tabelaDanos },
    { label: 'Kits de exemplo', count: kits },
    { label: 'Álbuns de exemplo', count: albuns },
    { label: 'Contratos de exemplo', count: contratos },
    { label: 'Orçamentos de exemplo', count: orcamentos },
    { label: 'Lançamentos financeiros de exemplo', count: financeiro },
    { label: 'Fornecedores de exemplo', count: fornecedores },
    { label: 'Contas com saldo/banco fictício a limpar', count: saldosIniciaisDemo },
    { label: 'Meta padrão fictícia / logs de cobrança demo', count: metasFinanceiras },
    { label: 'Registros de estoque de exemplo', count: estoque },
    { label: 'Locais de depósito de exemplo', count: locaisEstoque },
    { label: 'Bens internos de exemplo (Patrimônio)', count: patrimonio },
    { label: 'Veículos de frota de exemplo', count: veiculos },
    { label: 'Cartões de operação de locações demo', count: operacao },
    { label: 'Etapas de rotina com dados de exemplo a resetar', count: etapasOperacao },
    { label: 'Itens de fila / funil / notas WhatsApp de exemplo', count: whatsapp },
    { label: 'Compromissos de agenda de exemplo', count: agenda },
    { label: 'Checklists de locações demo', count: checklists },
    { label: 'Cupom / registros de fidelização de exemplo', count: fidelizacao },
    { label: 'Plantas de salão 2D de exemplo', count: salao2d },
    { label: 'Meta semanal padrão do Assistente Offline', count: assistente },
    { label: 'Simulações da calculadora vinculadas a dados demo', count: calculadora },
    { label: 'Telefone padrão / destaques demo da Vitrine', count: vitrine },
    { label: 'Usuários de exemplo', count: usuarios },
    { label: 'Itens de exemplo na lixeira', count: lixeira },
  ];

  const items = rawItems.filter((item) => item.count > 0);
  const total = rawItems.reduce((sum, item) => sum + item.count, 0);

  return {
    clientes,
    produtos,
    categorias,
    locacoes,
    locacaoAvancada,
    locaisEvento,
    tabelaDanos,
    kits,
    albuns,
    contratos,
    orcamentos,
    financeiro,
    fornecedores,
    saldosIniciaisDemo,
    metasFinanceiras,
    estoque,
    patrimonio,
    locaisEstoque,
    veiculos,
    operacao,
    etapasOperacao,
    whatsapp,
    agenda,
    checklists,
    fidelizacao,
    salao2d,
    assistente,
    calculadora,
    vitrine,
    usuarios,
    lixeira,
    total,
    items,
  };
}

/**
 * Verifica se ainda existem dados de demonstração no sistema.
 */
export function hasDemoData(): boolean {
  return previewDemoCleanup().total > 0;
}

/**
 * Remove SOMENTE registros comprovadamente de demonstração, após gerar um backup completo.
 * Se o backup falhar, lança erro e nenhum registro é alterado.
 */
export async function purgeAllDemoData(): Promise<PurgeResult> {
  const actorName =
    useAccessStore.getState().users.find((u) => u.id === useAccessStore.getState().currentUserId)
      ?.nome ?? 'Administrador';

  // 0. Backup obrigatório antes de apagar qualquer registro
  const backupRes = await useBackupStore.getState().createFullBackup({
    reason: 'pre_limpeza',
    actorName,
  });
  if (!backupRes.ok || !backupRes.record) {
    throw new Error(
      backupRes.error ||
        'Não foi possível gerar o backup de segurança antes da limpeza. Nenhum dado foi apagado.'
    );
  }

  // Confirma que o backup foi realmente gravado no armazenamento ativo (SQLite/Dexie ou localStorage)
  if (canUseAnyPersistentStorage()) {
    const rawBackup = safeReadTextOrNull(STORAGE_KEYS.backup);
    if (!rawBackup || !rawBackup.includes(backupRes.record.id)) {
      throw new Error(
        'O backup de segurança não pôde ser salvo no armazenamento local (espaço insuficiente?). Nenhum dado foi apagado.'
      );
    }
  }

  const p = computeDemoPartitions();
  const preview = previewDemoCleanup();

  const result: PurgeResult = {
    clientesRemovidos: preview.clientes,
    produtosRemovidos: preview.produtos,
    locacoesRemovidas: preview.locacoes,
    kitsRemovidos: preview.kits,
    contratosRemovidos: preview.contratos,
    orcamentosRemovidos: preview.orcamentos,
    financeiroRemovidos: preview.financeiro,
    fornecedoresRemovidos: preview.fornecedores,
    locaisEventoRemovidos: preview.locaisEvento,
    veiculosRemovidos: preview.veiculos,
    estoqueRemovidos: preview.estoque,
    patrimonioRemovidos: preview.patrimonio,
    whatsappRemovidos: preview.whatsapp,
    agendaRemovidos: preview.agenda,
    calculadoraRemovidos: preview.calculadora,
    locacaoAvancadaRemovidos: preview.locacaoAvancada,
    bancoRegistrosRemovidos: 0,
    backupId: backupRes.record.id,
  };

  // 1. Clientes
  useCustomersStore.setState({ customers: p.realCustomers });
  writeStorageJson(STORAGE_KEYS.clientes, p.realCustomers);

  // 2. Catálogo e Categorias
  const defaultCategory: CatalogCategory = {
    id: 'cat-geral',
    nome: 'Geral',
    paiId: null,
    icone: 'sparkles',
    cor: '#163BB8',
    folgaHigienizacaoHoras: 0,
    toleranciaQuebraPercent: 0,
    demonstracao: false,
  };
  const finalCategories = p.realCategories.length > 0 ? p.realCategories : [defaultCategory];
  useCatalogStore.setState({
    items: p.realItems,
    categories: finalCategories,
  });
  writeStorageJson(STORAGE_KEYS.catalogo, {
    categories: finalCategories,
    items: p.realItems,
    unitSeq: p.catalogStore.unitSeq,
  });

  // 3. Locações
  useRentalsStore.setState({ rentals: p.realRentals });
  writeStorageJson(STORAGE_KEYS.locacoes, p.realRentals);

  // 4. Locação Avançada — remove IDs de exemplo / flag demonstracao (aditivos, reservas, espera, locais e avarias)
  const nextAdv = {
    addendums: p.realAddendums,
    optionHolds: p.realOptionHolds,
    waitlist: p.realWaitlist,
    venues: p.realVenues,
    damageRules: p.realDamageRules,
  };
  useAdvancedRentalsStore.setState(nextAdv);
  writeStorageJson(STORAGE_KEYS.locacaoAvancada, nextAdv);

  // 5. Kits e Galeria
  useKitsGalleryStore.setState({
    kits: p.realKits,
    albums: p.realAlbums,
    photos: p.realPhotos,
  });
  writeStorageJson(STORAGE_KEYS.kitsGaleria, {
    kits: p.realKits,
    albums: p.realAlbums,
    photos: p.realPhotos,
  });

  // 6. Contratos — preserva templates e contratos reais
  useContractsStore.setState({ contracts: p.realContracts });
  writeStorageJson(STORAGE_KEYS.contratos, {
    templates: p.contractsStore.templates,
    contracts: p.realContracts,
  });

  // 7. Orçamentos — remove apenas IDs de exemplo / flag demonstracao
  useQuotesStore.setState({ quotes: p.realQuotes });
  writeStorageJson(STORAGE_KEYS.orcamentos, p.realQuotes);

  // 8. Financeiro — zera saldos/banco fictícios das contas e remove fornecedores e overrides de exemplo
  const nextFin = {
    accounts: p.cleanedAccounts,
    suppliers: p.realSuppliers,
    manualReceivables: p.realManualReceivables,
    linkedOverrides: p.nextLinkedOverrides,
    deposits: p.realDeposits,
    payables: p.realPayables,
    paidCommissions: p.finStore.paidCommissions,
    statementLines: p.finStore.statementLines,
  };
  useFinanceStore.setState(nextFin);
  writeStorageJson(STORAGE_KEYS.financeiro, nextFin);

  // 8b. Metas & Cobrança — zera meta padrão fictícia não personalizada e limpa logs de recebíveis demo
  const nextGoals = {
    monthlyGoalCentsByMonth: p.goalsStore.monthlyGoalCentsByMonth,
    defaultMonthlyGoalCents: p.nextDefaultGoalCents,
    collectionLogs: p.nextCollectionLogs,
  };
  useFinanceGoalsStore.setState(nextGoals);
  writeStorageJson(FINANCE_GOALS_STORAGE_KEY, nextGoals);

  // 8c. Pacote do Contador: fechamentos/reaberturas/pacotes são reais -> preservados integralmente

  // 9. Estoque — remove IDs de exemplo / flag demonstracao e locais de depósito demo
  const nextStock = {
    allocations: p.realAllocations,
    onStreet: p.realOnStreet,
    movements: p.realMovements,
    maintenanceOrders: p.realMaintenanceOrders,
    inventorySessions: p.stockStore.inventorySessions,
    cyclicSchedules: p.realCyclicSchedules,
    lostDemands: p.realLostDemands,
    replenishments: p.realReplenishments,
    locations: p.realLocations,
    thirdPartyItems: p.realThirdPartyItems,
  };
  useStockStore.setState(nextStock);
  writeStorageJson(STORAGE_KEYS.estoque, nextStock);

  // 9b. Patrimônio — remove apenas bens internos marcados explicitamente como demonstracao: true
  const nextPatrimony = {
    assets: p.realInternalAssets,
    seq: p.patrimonyStore.seq,
  };
  usePatrimonyAssetsStore.setState(nextPatrimony);
  writeStorageJson(STORAGE_KEYS.patrimonio, nextPatrimony);

  // 10. Operação — limpa etapas diárias com responsáveis/horários fictícios e cartões vinculados a locações demo
  const nextOp = {
    dailySteps: p.cleanedDailySteps,
    cardsByRentalId: p.nextCardsByRentalId,
  };
  useOperationStore.setState(nextOp);
  writeStorageJson(STORAGE_KEYS.operacao, nextOp);

  // 11. PDV: não possui dados demo de fábrica -> caixa aberto, vendas, suspensas e histórico preservados integralmente

  // 12. WhatsApp — remove IDs de exemplo; reseta telefone comercial fictício e mensagens simuladas
  const nextWa = {
    providerMode: p.waStore.providerMode,
    queue: p.realWaQueue,
    funnel: p.realWaFunnel,
    templates: p.waStore.templates,
    automations: p.waStore.automations,
    notes: p.realWaNotes,
    dispatchLogs: p.waStore.dispatchLogs,
    inboxMessages: [],
    quietHoursStart: p.waStore.quietHoursStart,
    quietHoursEnd: p.waStore.quietHoursEnd,
    dailyLimit: p.waStore.dailyLimit,
    businessPhone: p.cleanedBusinessPhone,
  };
  useWhatsAppStore.setState(nextWa);
  writeStorageJson(STORAGE_KEYS.whatsapp, nextWa);

  // 13. Agenda — remove apenas compromisso de exemplo
  const nextAgenda = {
    customEntries: p.realCustomEntries,
    dailyCapacityLimit: p.agendaStore.dailyCapacityLimit,
  };
  useAgendaStore.setState(nextAgenda);
  writeStorageJson(STORAGE_KEYS.agenda, nextAgenda);

  // 13b. Checklists — remove apenas progresso de locações demo removidas
  const nextChecklists = {
    templates: p.checklistStore.templates,
    progressByRentalId: p.nextProgressByRentalId,
  };
  useChecklistsStore.setState(nextChecklists);
  writeStorageJson(CHECKLISTS_STORAGE_KEY, nextChecklists);

  // 13c. Logística / Frota — remove veículos de demonstração
  const nextLogistics = {
    vehicles: p.realVehicles,
    routesByDate: p.logisticsStore.routesByDate,
  };
  useLogisticsStore.setState(nextLogistics);
  writeStorageJson(LOGISTICS_STORAGE_KEY, nextLogistics);

  // 13d. Compras & Reposição: não possui pedidos de exemplo -> preservada integralmente

  // 13e. Pós-Evento, NPS & Fidelização — remove cupom de fábrica e pesquisas/ajustes vinculados a registros demo
  const nextLoyalty = {
    rules: p.loyaltyStore.rules,
    surveys: p.realSurveys,
    adjustments: p.realAdjustments,
    coupons: p.realCoupons,
  };
  useLoyaltyStore.setState(nextLoyalty);
  writeStorageJson(LOYALTY_STORAGE_KEY, nextLoyalty);

  // 13f. Layout do Salão 2D — remove apenas plantas marcadas como demonstracao
  const nextActiveSalonId =
    p.realSalons.find((l) => l.id === p.salonStore.activeLayoutId)?.id ??
    p.realSalons[0]?.id ??
    '';
  useSalonStore.setState({
    layouts: p.realSalons,
    activeLayoutId: nextActiveSalonId,
  });
  writeStorageJson(SALON_STORAGE_KEY, {
    layouts: p.realSalons,
    activeLayoutId: nextActiveSalonId,
  });

  // 13g. Assistente Offline — zera meta semanal padrão inicial e limpa alertas dispensados
  const nextAssistant = {
    horizonWeeks: p.assistantStore.horizonWeeks,
    weeklyTargetCents: p.nextWeeklyTargetCents,
    dismissedActionIds: [],
  };
  useAssistantStore.setState(nextAssistant);
  writeStorageJson(ASSISTANT_STORAGE_KEY, nextAssistant);

  // 13g2. Calculadora — remove simulações vinculadas a clientes ou produtos demo removidos
  const nextCalculator = {
    ratios: p.calculatorStore.ratios,
    saved: p.realCalculatorSaved,
  };
  useCalculatorStore.setState(nextCalculator);
  writeStorageJson(CALCULATOR_STORAGE_KEY, nextCalculator);

  // 13h. Vitrine — limpa telefone/URL fictícios padrão e overrides de produtos/kits/categorias removidos
  const nextVitrine = {
    config: {
      ...p.vitrineStore.config,
      whatsappNumber: p.cleanedVitrineWhatsapp,
      publishedUrl: p.cleanedVitrinePublishedUrl,
      lastPublishedAt: p.cleanedVitrinePublishedAt,
      lastPublishedHash: p.cleanedVitrinePublishedHash,
    },
    productOverrides: p.nextVitrineProductOverrides,
    kitOverrides: p.nextVitrineKitOverrides,
    hiddenCategoryIds: p.nextVitrineHiddenCats,
  };
  useVitrineStore.setState(nextVitrine);
  writeStorageJson(STORAGE_KEYS.vitrine, nextVitrine);
  try {
    localStorage.removeItem(STORAGE_KEYS.vitrineCart);
  } catch {
    // Sem acesso ao localStorage em modo restrito
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEYS.vitrineOriginIg);
    }
  } catch {
    // Sem acesso ao sessionStorage em modo restrito
  }

  // 14. Usuários de Acesso e Lixeira (mantém usuários reais + administrador atual como permanente)
  const cleanedUsers = p.activeUser
    ? [{ ...p.activeUser, demonstracao: false }, ...p.realUsers]
    : p.realUsers;
  useAccessStore.setState({
    users: cleanedUsers,
    currentUserId: p.activeUser?.id ?? p.accessStore.currentUserId,
    trashItems: p.realTrash,
  });
  useAccessStore.getState().logAudit(
    'Administração',
    'Limpeza de demonstração',
    `Backup ${backupRes.record.id}. Removidos: ${result.clientesRemovidos} clientes, ${result.produtosRemovidos} produtos, ${result.locacoesRemovidas} locações, ${result.kitsRemovidos} kits, ${result.orcamentosRemovidos} orçamentos, ${result.financeiroRemovidos} lançamentos financeiros, ${result.patrimonioRemovidos ?? 0} bens de patrimônio, ${preview.fidelizacao ?? 0} registros de fidelização/NPS, ${preview.vitrine ?? 0} itens/ajustes da vitrine, ${preview.fornecedores ?? 0} fornecedores, ${preview.veiculos ?? 0} veículos e ${preview.locaisEvento ?? 0} locais de eventos de exemplo.`
  );
  useAccessStore.getState().persistNow();

  // 15. Limpar histórico de erros simulados
  useErrorStore.getState().clearSimulatedErrors();

  // 16. Limpar repositório persistente (Dexie e SQLite filtram exclusivamente demonstracao = true/1)
  try {
    await flushDatabaseWrites();
    const repo = getRepository();
    result.bancoRegistrosRemovidos = await repo.clearDemoRecords();
  } catch {
    // Em ambiente headless ou sem IndexedDB, ignora silenciosamente
  }

  return result;
}
