import { resolveCompanyDisplayName } from '../../config/brand.config';
import { formatDateBR, type LocalDate } from '../../shared/utils/dates';
import { formatBRL, roundHalfUp, type Cents } from '../../shared/utils/money';
import type { CompanyInfo } from '../acesso/types';
import { escapeHtml } from '../checklists/checklistEngine';
import { buildCsvContent } from '../relatorios/exportHelpers';
import { addMonthsIso, normalizeLocalDate } from './financeCalculations';
import type {
  ComputedPayable,
  ComputedReceivable,
  FinancialAccount,
  PayableItem,
} from './types';

export type AgingBucketId = '1_7' | '8_15' | '16_30' | '31_plus';

export interface AgingBucketSummary {
  id: AgingBucketId;
  label: string;
  color: string;
  bg: string;
  count: number;
  totalCents: Cents;
  items: ComputedReceivable[];
}

export interface AgingReport {
  totalOpenCents: Cents;
  totalOverdueCents: Cents;
  overdueCount: number;
  dueTodayCents: Cents;
  dueTodayCount: number;
  delinquencyRatePercent: number;
  buckets: AgingBucketSummary[];
}

export interface MonthlyGoalProgress {
  monthPrefix: string; // YYYY-MM
  metaCents: Cents;
  realizadoCents: Cents;
  previstoAbertoCents: Cents;
  projecaoTotalCents: Cents;
  atingimentoPercent: number;
  projecaoPercent: number;
  faltaCents: Cents;
  diasRestantes: number;
  ritmoDiarioNecessarioCents: Cents;
  status: 'batida' | 'no_ritmo' | 'atencao' | 'risco';
}

export interface HorizonForecastRow {
  days: 30 | 60 | 90;
  label: string;
  entradasPrevistasCents: Cents;
  saidasPrevistasCents: Cents;
  saldoPeriodoCents: Cents;
  saldoAcumuladoCents: Cents;
}

export interface RecurringPayableCandidate {
  sourcePayable: PayableItem;
  nextDueDate: LocalDate;
  alreadyExists: boolean;
}

function addDaysLocalIso(iso: string, days: number): string {
  const safe = normalizeLocalDate(iso);
  const d = new Date(`${safe}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function computeMonthlyGoalProgress(input: {
  monthPrefix: string;
  metaCents: Cents;
  receivables: ComputedReceivable[];
  todayIso: LocalDate;
}): MonthlyGoalProgress {
  const safeMeta = Math.max(0, Math.round(input.metaCents || 0));
  const safeToday = normalizeLocalDate(input.todayIso);

  let realizadoCents = 0;
  let previstoAbertoCents = 0;

  for (const r of input.receivables) {
    if (r.status === 'estornado') continue;
    const paidDate = r.dataPagamento ?? r.vencimento;
    if (r.valorPagoCents > 0 && paidDate.startsWith(input.monthPrefix)) {
      realizadoCents += r.valorPagoCents;
    }
    if (r.saldoAbertoCents > 0 && r.vencimento.startsWith(input.monthPrefix)) {
      previstoAbertoCents += r.saldoAbertoCents;
    }
  }

  const projecaoTotalCents = realizadoCents + previstoAbertoCents;
  const atingimentoPercent =
    safeMeta > 0 ? roundHalfUp((realizadoCents * 100) / safeMeta) : 0;
  const projecaoPercent =
    safeMeta > 0 ? roundHalfUp((projecaoTotalCents * 100) / safeMeta) : 0;
  const faltaCents = Math.max(0, safeMeta - realizadoCents);

  const [yStr, mStr] = input.monthPrefix.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const lastDay = new Date(y, m, 0).getDate();
  const todayMonth = safeToday.slice(0, 7);
  const currentDay = Number(safeToday.slice(8, 10)) || 1;
  const diasRestantes =
    todayMonth === input.monthPrefix
      ? Math.max(1, lastDay - currentDay + 1)
      : todayMonth < input.monthPrefix
        ? lastDay
        : 0;

  const ritmoDiarioNecessarioCents =
    diasRestantes > 0 && faltaCents > 0 ? Math.ceil(faltaCents / diasRestantes) : 0;

  let status: MonthlyGoalProgress['status'] = 'risco';
  if (safeMeta <= 0 || atingimentoPercent >= 100) status = 'batida';
  else if (projecaoPercent >= 95 || atingimentoPercent >= 70) status = 'no_ritmo';
  else if (projecaoPercent >= 65 || atingimentoPercent >= 40) status = 'atencao';

  return {
    monthPrefix: input.monthPrefix,
    metaCents: safeMeta,
    realizadoCents,
    previstoAbertoCents,
    projecaoTotalCents,
    atingimentoPercent,
    projecaoPercent,
    faltaCents,
    diasRestantes,
    ritmoDiarioNecessarioCents,
    status,
  };
}

export function buildAgingReport(receivables: ComputedReceivable[]): AgingReport {
  const buckets: AgingBucketSummary[] = [
    { id: '1_7', label: '1 a 7 dias', color: '#B45309', bg: '#FEF3C7', count: 0, totalCents: 0, items: [] },
    { id: '8_15', label: '8 a 15 dias', color: '#C2410C', bg: '#FFEDD5', count: 0, totalCents: 0, items: [] },
    { id: '16_30', label: '16 a 30 dias', color: '#B91C1C', bg: '#FEE2E2', count: 0, totalCents: 0, items: [] },
    { id: '31_plus', label: '+30 dias', color: '#7F1D1D', bg: '#FECACA', count: 0, totalCents: 0, items: [] },
  ];

  let totalOpenCents = 0;
  let totalOverdueCents = 0;
  let overdueCount = 0;
  let dueTodayCents = 0;
  let dueTodayCount = 0;

  for (const r of receivables) {
    if (r.status === 'estornado' || r.status === 'pago' || r.saldoAbertoCents <= 0) continue;
    totalOpenCents += r.saldoAbertoCents;

    if (r.status === 'vence_hoje') {
      dueTodayCents += r.saldoAbertoCents;
      dueTodayCount += 1;
      continue;
    }

    if (r.status === 'atrasado' && r.diasAtraso > 0) {
      totalOverdueCents += r.saldoAbertoCents;
      overdueCount += 1;
      const idx =
        r.diasAtraso <= 7 ? 0 : r.diasAtraso <= 15 ? 1 : r.diasAtraso <= 30 ? 2 : 3;
      buckets[idx].count += 1;
      buckets[idx].totalCents += r.saldoAbertoCents;
      buckets[idx].items.push(r);
    }
  }

  for (const b of buckets) {
    b.items.sort((a, c) => c.diasAtraso - a.diasAtraso);
  }

  const delinquencyRatePercent =
    totalOpenCents > 0 ? roundHalfUp((totalOverdueCents * 100) / totalOpenCents) : 0;

  return {
    totalOpenCents,
    totalOverdueCents,
    overdueCount,
    dueTodayCents,
    dueTodayCount,
    delinquencyRatePercent,
    buckets,
  };
}

export function buildHorizonForecast(input: {
  receivables: ComputedReceivable[];
  payables: ComputedPayable[];
  accounts: FinancialAccount[];
  todayIso: LocalDate;
}): HorizonForecastRow[] {
  const safeToday = normalizeLocalDate(input.todayIso);
  const currentBalance = input.accounts
    .filter((a) => a.ativo)
    .reduce((sum, acc) => {
      const inSum = input.receivables
        .filter((r) => r.status !== 'estornado' && r.contaId === acc.id)
        .reduce((s, r) => s + r.valorPagoCents, 0);
      const outSum = input.payables
        .filter((p) => p.status !== 'estornado' && p.contaId === acc.id)
        .reduce((s, p) => s + p.valorPagoCents, 0);
      return sum + acc.saldoInicialCents + inSum - outSum;
    }, 0);

  const horizons: Array<{ days: 30 | 60 | 90; label: string }> = [
    { days: 30, label: 'Próximos 30 dias' },
    { days: 60, label: '31 a 60 dias' },
    { days: 90, label: '61 a 90 dias' },
  ];

  let running = currentBalance;
  return horizons.map(({ days, label }) => {
    const startIso = days === 30 ? safeToday : addDaysLocalIso(safeToday, days - 29);
    const endIso = addDaysLocalIso(safeToday, days);

    const entradasPrevistasCents = input.receivables
      .filter(
        (r) =>
          r.status !== 'estornado' &&
          r.status !== 'pago' &&
          r.saldoAbertoCents > 0 &&
          (days === 30 ? r.vencimento <= endIso : r.vencimento >= startIso && r.vencimento <= endIso)
      )
      .reduce((s, r) => s + r.saldoAbertoCents, 0);

    const saidasPrevistasCents = input.payables
      .filter(
        (p) =>
          p.status !== 'estornado' &&
          p.status !== 'pago' &&
          p.saldoAbertoCents > 0 &&
          (days === 30 ? p.vencimento <= endIso : p.vencimento >= startIso && p.vencimento <= endIso)
      )
      .reduce((s, p) => s + p.saldoAbertoCents, 0);

    const saldoPeriodoCents = entradasPrevistasCents - saidasPrevistasCents;
    running += saldoPeriodoCents;

    return {
      days,
      label,
      entradasPrevistasCents,
      saidasPrevistasCents,
      saldoPeriodoCents,
      saldoAcumuladoCents: running,
    };
  });
}

export function buildRecurringPayableCandidates(
  payables: PayableItem[],
  referenceMonthPrefix?: string
): RecurringPayableCandidate[] {
  const existingKeys = new Set(
    payables
      .filter((p) => p.statusOverride !== 'estornado')
      .map((p) => `${p.descricao.trim().toLowerCase()}|${normalizeLocalDate(p.vencimento)}`)
  );

  // Mantém apenas o vencimento mais recente por descrição + recorrência
  const latestByKey = new Map<string, PayableItem>();
  for (const p of payables) {
    if (p.recorrencia === 'unica' || p.statusOverride === 'estornado') continue;
    const key = `${p.descricao.trim().toLowerCase()}|${p.recorrencia}`;
    const current = latestByKey.get(key);
    if (!current || p.vencimento > current.vencimento) {
      latestByKey.set(key, p);
    }
  }

  const candidates: RecurringPayableCandidate[] = [];
  for (const sourcePayable of latestByKey.values()) {
    const nextDueDate =
      sourcePayable.recorrencia === 'semanal'
        ? addDaysLocalIso(sourcePayable.vencimento, 7)
        : addMonthsIso(sourcePayable.vencimento, 1);

    if (referenceMonthPrefix && !nextDueDate.startsWith(referenceMonthPrefix)) {
      // Ainda exibimos candidatas semanais/mensais ordenadas pela próxima data
    }

    const existsKey = `${sourcePayable.descricao.trim().toLowerCase()}|${nextDueDate}`;
    candidates.push({
      sourcePayable,
      nextDueDate,
      alreadyExists: existingKeys.has(existsKey),
    });
  }

  return candidates.sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
}

export function buildCollectionWhatsAppMessage(input: {
  receivable: ComputedReceivable;
  company: CompanyInfo;
}): string {
  const r = input.receivable;
  const valor = formatBRL(r.saldoAbertoCents);
  const venc = formatDateBR(r.vencimento);
  const companyDisplayName = resolveCompanyDisplayName(input.company.nomeFantasia);
  const pixLine = input.company.chavePix
    ? `\nChave Pix: ${input.company.chavePix}`
    : '';

  if (r.diasAtraso === 0) {
    return [
      `Olá, ${r.clienteNome}! Tudo bem?`,
      `Passando para lembrar que o título *${r.codigo}* (${r.descricao}) vence hoje (${venc}), no valor de *${valor}*.`,
      pixLine.trim(),
      `Se já tiver efetuado o pagamento, pode desconsiderar e nos enviar o comprovante. Obrigado! — ${companyDisplayName}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (r.diasAtraso <= 7) {
    return [
      `Olá, ${r.clienteNome}! Tudo bem?`,
      `Identificamos em nosso sistema o título *${r.codigo}* (${r.descricao}) com vencimento em ${venc} (*${r.diasAtraso} dia(s) em atraso*).`,
      `Valor atualizado: *${valor}*.`,
      pixLine.trim(),
      `Podemos ajudar com a regularização? Agradecemos o retorno! — ${companyDisplayName}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `Olá, ${r.clienteNome}.`,
    `Consta em aberto em ${companyDisplayName} o título *${r.codigo}* (${r.descricao}), vencido em ${venc} (${r.diasAtraso} dias em atraso), no valor atualizado de *${valor}*.`,
    pixLine.trim(),
    `Por favor, entre em contato hoje para quitarmos ou negociarmos a melhor forma de acerto. Caso já tenha pago, envie o comprovante por aqui.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildAgingCsv(items: ComputedReceivable[]): string {
  const headers = [
    'Codigo',
    'Cliente',
    'Telefone',
    'Descricao',
    'Vencimento',
    'Dias Atraso',
    'Principal (R$)',
    'Juros+Multa (R$)',
    'Total Atualizado (R$)',
    'Situacao',
  ];

  const rows = items.map((r) => [
    r.codigo,
    r.clienteNome,
    r.clienteTelefone ?? '',
    r.descricao,
    formatDateBR(r.vencimento),
    r.diasAtraso,
    (Math.max(0, r.valorOriginalCents - r.valorPagoCents) / 100).toFixed(2).replace('.', ','),
    ((r.jurosCents + r.multaCents) / 100).toFixed(2).replace('.', ','),
    (r.saldoAbertoCents / 100).toFixed(2).replace('.', ','),
    r.status === 'atrasado' ? 'Atrasado' : 'Vence hoje',
  ]);

  return buildCsvContent(headers, rows);
}

export function buildExecutiveFinanceHtml(input: {
  company: CompanyInfo;
  monthPrefix: string;
  goal: MonthlyGoalProgress;
  aging: AgingReport;
  horizons: HorizonForecastRow[];
  printHeader?: string;
  printFooter?: string;
}): string {
  const e = escapeHtml;
  const [y, m] = input.monthPrefix.split('-');
  const monthLabel = `${m}/${y}`;
  const companyDisplayName = resolveCompanyDisplayName(input.company.nomeFantasia);
  const logoSrc = input.company.logoDataUrl?.startsWith('data:image/')
    ? input.company.logoDataUrl
    : '';
  const safeHeaderNote = input.printHeader?.trim() ?? '';
  const safeFooterNote = input.printFooter?.trim() ?? '';

  const bucketRows = input.aging.buckets
    .map(
      (b) =>
        `<tr><td>${e(b.label)}</td><td class="num">${e(b.count)}</td><td class="num">${e(formatBRL(b.totalCents))}</td></tr>`
    )
    .join('');

  const horizonRows = input.horizons
    .map(
      (h) =>
        `<tr><td>${e(h.label)}</td><td class="num">${e(formatBRL(h.entradasPrevistasCents))}</td><td class="num">${e(formatBRL(h.saidasPrevistasCents))}</td><td class="num"><strong>${e(formatBRL(h.saldoAcumuladoCents))}</strong></td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Metas &amp; Inadimplência — ${e(monthLabel)}</title>
  <style>
    * { box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    body { font-family:Inter,system-ui,sans-serif; margin:0; background:#FFFFFF; color:#0F172A; font-size:12.5px; line-height:1.4; }
    .wrap { max-width:860px; margin:0 auto; padding:20px 16px 32px; background:#FFFFFF; }
    header { background:#FFFFFF; color:#0F172A; border:1px solid #CBD5E1; padding:16px 18px; border-radius:10px; margin-bottom:12px; display:flex; align-items:flex-start; justify-content:space-between; gap:14px; overflow:visible; height:auto; }
    .head-main { min-width:0; }
    .head-logo { max-height:44px; max-width:130px; background:#FFFFFF; border-radius:6px; padding:2px 4px; object-fit:contain; flex-shrink:0; }
    header h1 { margin:4px 0; font-size:20px; line-height:1.28; color:#0F172A; }
    header p { margin:4px 0 0; font-size:12px; color:#334155; }
    .brand { font-size:11px; color:#334155; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
    .header-note { margin-top:4px; font-size:11.5px; color:#334155; white-space:pre-line; }
    .grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-bottom:12px; break-inside:avoid; page-break-inside:avoid; }
    .kpi { background:#FFFFFF; border:1px solid #CBD5E1; border-radius:10px; padding:10px 12px; break-inside:avoid; page-break-inside:avoid; }
    .kpi small { color:#334155; display:block; font-size:10.5px; text-transform:uppercase; }
    .kpi strong { font-size:16px; color:#0F172A; font-variant-numeric:tabular-nums; white-space:nowrap; }
    .card { background:#FFFFFF; border:1px solid #CBD5E1; border-radius:10px; padding:14px 16px; margin-bottom:12px; overflow:visible; height:auto; }
    h2 { margin:0 0 10px; font-size:14px; color:#0F172A; border-bottom:1px solid #E2E8F0; padding-bottom:6px; break-after:avoid; page-break-after:avoid; }
    table { width:100%; border-collapse:collapse; font-size:12px; background:#FFFFFF; }
    thead { display:table-header-group; }
    tfoot { display:table-row-group; }
    tr { break-inside:avoid; page-break-inside:avoid; background:#FFFFFF; }
    th, td { border-bottom:1px solid #E2E8F0; padding:7px 6px; text-align:left; background:#FFFFFF; color:#0F172A; vertical-align:top; word-break:break-word; }
    th { font-size:10.5px; text-transform:uppercase; color:#334155; border-bottom:1px solid #CBD5E1; }
    .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
    .actions { text-align:right; margin-bottom:10px; }
    button { background:#0F172A; color:#FFFFFF; border:none; border-radius:8px; padding:8px 14px; font-weight:600; cursor:pointer; }
    .doc-footer { margin-top:12px; padding-top:8px; border-top:1px solid #E2E8F0; text-align:center; font-size:11px; color:#334155; white-space:pre-line; break-inside:avoid; page-break-inside:avoid; }
    @page { size:A4 portrait; margin:10mm 12mm; }
    @media print {
      .actions { display:none !important; }
      body { background:#FFFFFF !important; }
      .wrap { max-width:100%; padding:0; }
      tr, header, .grid, .doc-footer { break-inside:avoid; page-break-inside:avoid; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="actions"><button type="button" onclick="window.print()">Imprimir / Salvar PDF</button></div>
    <header>
      <div class="head-main">
        <div class="brand">${e(companyDisplayName)} · Relatório Financeiro Avançado</div>
        <h1>Metas, Previsão e Inadimplência — ${e(monthLabel)}</h1>
        <p>Taxa de inadimplência atual: ${e(input.aging.delinquencyRatePercent)}% · ${e(input.aging.overdueCount)} título(s) em atraso</p>
        ${safeHeaderNote ? `<div class="header-note">${e(safeHeaderNote)}</div>` : ''}
      </div>
      ${logoSrc ? `<img class="head-logo" src="${e(logoSrc)}" alt="${e(companyDisplayName)}" />` : ''}
    </header>
    <div class="grid">
      <div class="kpi"><small>Meta do mês</small><strong>${e(formatBRL(input.goal.metaCents))}</strong></div>
      <div class="kpi"><small>Realizado (${e(input.goal.atingimentoPercent)}%)</small><strong>${e(formatBRL(input.goal.realizadoCents))}</strong></div>
      <div class="kpi"><small>Projeção total (${e(input.goal.projecaoPercent)}%)</small><strong>${e(formatBRL(input.goal.projecaoTotalCents))}</strong></div>
    </div>
    <section class="card">
      <h2>Régua de Inadimplência (Aging)</h2>
      <table>
        <thead><tr><th>Faixa de atraso</th><th class="num">Títulos</th><th class="num">Total atualizado</th></tr></thead>
        <tbody>${bucketRows}</tbody>
      </table>
    </section>
    <section class="card">
      <h2>Previsão de Caixa — 30 / 60 / 90 dias</h2>
      <table>
        <thead><tr><th>Período</th><th class="num">Entradas previstas</th><th class="num">Saídas previstas</th><th class="num">Saldo acumulado</th></tr></thead>
        <tbody>${horizonRows}</tbody>
      </table>
    </section>
    ${safeFooterNote ? `<footer class="doc-footer">${e(safeFooterNote)}</footer>` : ''}
  </div>
</body>
</html>`;
}
