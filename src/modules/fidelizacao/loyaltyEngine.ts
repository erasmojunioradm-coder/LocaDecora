import { resolveCompanyDisplayName } from '../../config/brand.config';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import { diffDaysLocal, formatDateBR, type LocalDate } from '../../shared/utils/dates';
import { formatBRL, percentageOfCents, roundHalfUp, type Cents } from '../../shared/utils/money';
import type { CompanyInfo } from '../acesso/types';
import { escapeHtml } from '../checklists/checklistEngine';
import type { Customer } from '../clientes/types';
import type { RentalContract } from '../locacao/types';
import { buildCsvContent } from '../relatorios/exportHelpers';
import type {
  CustomerLoyaltyBalance,
  LoyaltyAdjustment,
  LoyaltyCoupon,
  LoyaltyRules,
  NpsSummary,
  NpsSurveyEntry,
} from './types';

export const DEFAULT_LOYALTY_RULES: LoyaltyRules = {
  cashbackPercent: 3,
  minRentalForCashbackCents: 20000, // R$ 200,00
  inactiveDaysThreshold: 90,
  referralBonusCents: 5000, // R$ 50,00
};

export function computeNpsSummary(surveys: NpsSurveyEntry[]): NpsSummary {
  const answered = surveys.filter(
    (s) => typeof s.nota === 'number' && Number.isFinite(s.nota) && s.nota >= 0 && s.nota <= 10
  );
  const promoters = answered.filter((s) => (s.nota ?? 0) >= 9).length;
  const passives = answered.filter((s) => (s.nota ?? 0) >= 7 && (s.nota ?? 0) <= 8).length;
  const detractors = answered.filter((s) => (s.nota ?? 0) <= 6).length;
  const totalAnswered = answered.length;
  const npsScore =
    totalAnswered > 0
      ? Math.round(((promoters - detractors) / totalAnswered) * 100)
      : 0;
  const averageRating =
    totalAnswered > 0
      ? Math.round((answered.reduce((s, a) => s + (a.nota ?? 0), 0) / totalAnswered) * 10) / 10
      : 0;

  return {
    totalSent: surveys.length,
    totalAnswered,
    promoters,
    passives,
    detractors,
    npsScore,
    averageRating,
  };
}

export function computeLoyaltyTier(
  totalSpentCents: Cents
): CustomerLoyaltyBalance['nivel'] {
  if (totalSpentCents >= 1500000) return 'Diamante'; // R$ 15.000+
  if (totalSpentCents >= 700000) return 'Ouro'; // R$ 7.000+
  if (totalSpentCents >= 250000) return 'Prata'; // R$ 2.500+
  return 'Bronze';
}

export function computeCustomerLoyaltyBalances(params: {
  customers: Customer[];
  rentals: RentalContract[];
  adjustments: LoyaltyAdjustment[];
  rules: LoyaltyRules;
}): CustomerLoyaltyBalance[] {
  const pct = Math.max(0, Math.min(20, params.rules.cashbackPercent || 0));
  const minRental = Math.max(0, params.rules.minRentalForCashbackCents || 0);

  const eligibleByCustomer = new Map<string, { spent: Cents; count: number; cashback: Cents }>();
  for (const r of params.rentals) {
    if (r.status !== 'devolvida' && r.status !== 'finalizada') continue;
    const prev = eligibleByCustomer.get(r.clienteId) ?? { spent: 0, count: 0, cashback: 0 };
    const value = Math.max(0, r.totalCents || 0);
    const earned = value >= minRental ? percentageOfCents(value, pct) : 0;
    eligibleByCustomer.set(r.clienteId, {
      spent: prev.spent + value,
      count: prev.count + 1,
      cashback: prev.cashback + earned,
    });
  }

  const adjByCustomer = new Map<string, { credit: Cents; redeem: Cents }>();
  for (const a of params.adjustments) {
    const prev = adjByCustomer.get(a.clienteId) ?? { credit: 0, redeem: 0 };
    const v = Math.max(0, Math.round(a.valorCents || 0));
    if (a.tipo === 'resgate') {
      adjByCustomer.set(a.clienteId, { ...prev, redeem: prev.redeem + v });
    } else {
      adjByCustomer.set(a.clienteId, { ...prev, credit: prev.credit + v });
    }
  }

  return params.customers
    .filter((c) => !c.anonimizado)
    .map((c) => {
      const rData = eligibleByCustomer.get(c.id) ?? { spent: 0, count: 0, cashback: 0 };
      const aData = adjByCustomer.get(c.id) ?? { credit: 0, redeem: 0 };
      const totalSpent = Math.max(rData.spent, c.totalGastoCents || 0);
      const saldoDisponivelCents = Math.max(0, rData.cashback + aData.credit - aData.redeem);
      return {
        clienteId: c.id,
        clienteNome: c.nome,
        clienteTelefone: c.telefone,
        totalGastoElegivelCents: totalSpent,
        cashbackGeradoCents: rData.cashback,
        ajustesCreditosCents: aData.credit,
        resgatesCents: aData.redeem,
        saldoDisponivelCents,
        locacoesElegiveis: rData.count,
        nivel: computeLoyaltyTier(totalSpent),
      };
    })
    .sort((a, b) => b.saldoDisponivelCents - a.saldoDisponivelCents || b.totalGastoElegivelCents - a.totalGastoElegivelCents);
}

export function findPostEventPendingSurveys(params: {
  rentals: RentalContract[];
  surveys: NpsSurveyEntry[];
  customers: Customer[];
}): RentalContract[] {
  const surveyedIds = new Set(params.surveys.map((s) => s.rentalId));
  const blockedIds = new Set(
    params.customers.filter((c) => c.anonimizado).map((c) => c.id)
  );
  return params.rentals
    .filter(
      (r) =>
        (r.status === 'devolvida' || r.status === 'finalizada') &&
        !surveyedIds.has(r.id) &&
        !blockedIds.has(r.clienteId)
    )
    .sort((a, b) => b.dataDevolucaoPrevista.localeCompare(a.dataDevolucaoPrevista));
}

export function findInactiveCustomersForReactivation(params: {
  customers: Customer[];
  thresholdDays: number;
  todayIso: LocalDate;
}): Array<{ customer: Customer; diasInativo: number }> {
  const safeThreshold = Math.max(15, Math.round(params.thresholdDays || 90));
  return params.customers
    .filter((c) => !c.anonimizado && Boolean(c.ultimaLocacaoData))
    .map((customer) => ({
      customer,
      diasInativo: Math.max(0, diffDaysLocal(customer.ultimaLocacaoData!, params.todayIso)),
    }))
    .filter((entry) => entry.diasInativo >= safeThreshold)
    .sort((a, b) => b.diasInativo - a.diasInativo);
}

export function validateCouponForRental(params: {
  coupon: LoyaltyCoupon;
  rentalSubtotalCents: Cents;
  todayIso: LocalDate;
}): { valid: boolean; discountCents: Cents; reason?: string } {
  const c = params.coupon;
  if (!c.ativo) return { valid: false, discountCents: 0, reason: 'Cupom inativo.' };
  if (c.validade && c.validade < params.todayIso) {
    return { valid: false, discountCents: 0, reason: 'Cupom vencido.' };
  }
  if (c.limiteUsos > 0 && c.usosRealizados >= c.limiteUsos) {
    return { valid: false, discountCents: 0, reason: 'Limite de usos atingido.' };
  }
  if (params.rentalSubtotalCents < c.valorMinimoCents) {
    return {
      valid: false,
      discountCents: 0,
      reason: `Valor mínimo de ${formatBRL(c.valorMinimoCents)} não atingido.`,
    };
  }
  const rawDiscount =
    c.tipo === 'percentual'
      ? percentageOfCents(params.rentalSubtotalCents, Math.max(0, Math.min(50, c.valor)))
      : Math.max(0, Math.round(c.valor));
  const discountCents = Math.min(params.rentalSubtotalCents, roundHalfUp(rawDiscount));
  return { valid: true, discountCents };
}

export function buildNpsWhatsAppMessage(params: {
  rental: RentalContract;
  company: CompanyInfo;
}): string {
  const companyDisplayName = resolveCompanyDisplayName(params.company.nomeFantasia);
  return [
    `Olá, ${params.rental.clienteNome}! Tudo bem?`,
    `Foi um prazer participar do seu evento (*${params.rental.numero}*) com a ${companyDisplayName}!`,
    'De *0 a 10*, que nota você daria para nosso atendimento e nossas peças? Se puder, conte também o que mais gostou ou o que podemos melhorar.',
    'Sua opinião ajuda muito a nossa equipe!',
  ].join('\n');
}

export function buildReactivationWhatsAppMessage(params: {
  customer: Customer;
  balanceCents: Cents;
  company: CompanyInfo;
  couponCode?: string;
}): string {
  const companyDisplayName = resolveCompanyDisplayName(params.company.nomeFantasia);
  const parts = [
    `Olá, ${params.customer.nome}! Sentimos sua falta por aqui na ${companyDisplayName}.`,
    'Estamos com novidades lindas no acervo para o seu próximo evento!',
  ];
  if (params.balanceCents > 0) {
    parts.push(`Você possui *${formatBRL(params.balanceCents)}* de saldo de fidelidade disponível para usar.`);
  }
  if (params.couponCode) {
    parts.push(`Use o cupom *${params.couponCode}* na sua próxima reserva.`);
  }
  parts.push('Quer que eu te envie nosso catálogo atualizado?');
  return parts.join('\n');
}

export function buildLoyaltyCsv(balances: CustomerLoyaltyBalance[]): string {
  const headers = [
    'Cliente',
    'Telefone',
    'Nivel',
    'Locacoes Elegiveis',
    'Gasto Total (R$)',
    'Cashback Gerado (R$)',
    'Saldo Disponivel (R$)',
  ];
  const rows = balances.map((b) => [
    b.clienteNome,
    b.clienteTelefone,
    b.nivel,
    b.locacoesElegiveis,
    (b.totalGastoElegivelCents / 100).toFixed(2).replace('.', ','),
    (b.cashbackGeradoCents / 100).toFixed(2).replace('.', ','),
    (b.saldoDisponivelCents / 100).toFixed(2).replace('.', ','),
  ]);
  return buildCsvContent(headers, rows);
}

export function buildLoyaltyReportHtml(params: {
  company: CompanyInfo;
  nps: NpsSummary;
  balances: CustomerLoyaltyBalance[];
  todayIso: LocalDate;
  printHeader?: string;
  printFooter?: string;
}): string {
  const e = escapeHtml;
  const companyDisplayName = resolveCompanyDisplayName(params.company.nomeFantasia);
  const logoUrl = getSafeCompanyLogoUrl(params.company.logoDataUrl);
  const rows = params.balances
    .slice(0, 30)
    .map(
      (b) =>
        `<tr><td>${e(b.clienteNome)}</td><td>${e(b.nivel)}</td><td class="num">${e(b.locacoesElegiveis)}</td><td class="num">${e(formatBRL(b.totalGastoElegivelCents))}</td><td class="num"><strong>${e(formatBRL(b.saldoDisponivelCents))}</strong></td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>NPS &amp; Fidelização — ${e(formatDateBR(params.todayIso))}</title>
  <style>
    * { box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    body { font-family:Inter,system-ui,sans-serif; margin:0; background:#FFFFFF; color:#0F172A; font-size:12.5px; line-height:1.4; }
    .wrap { max-width:860px; margin:0 auto; padding:20px 16px 32px; background:#FFFFFF; }
    header { background:#FFFFFF; color:#0F172A; border:1px solid #CBD5E1; padding:16px 18px; border-radius:10px; margin-bottom:12px; break-inside:avoid; page-break-inside:avoid; overflow:visible; height:auto; }
    header h1 { margin:4px 0; font-size:20px; line-height:1.28; color:#0F172A; }
    .brand { font-size:11px; color:#334155; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
    .brand-logo { max-height:42px; max-width:160px; width:auto; height:auto; object-fit:contain; background:#FFFFFF; border-radius:6px; padding:2px 0; display:block; margin-bottom:6px; }
    .grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin-bottom:12px; break-inside:avoid; page-break-inside:avoid; }
    .kpi { background:#FFFFFF; border:1px solid #CBD5E1; border-radius:10px; padding:10px 12px; break-inside:avoid; page-break-inside:avoid; }
    .kpi small { color:#334155; display:block; font-size:10.5px; text-transform:uppercase; }
    .kpi strong { font-size:17px; color:#0F172A; white-space:nowrap; font-variant-numeric:tabular-nums; }
    .card { background:#FFFFFF; border:1px solid #CBD5E1; border-radius:10px; padding:14px 16px; overflow:visible; height:auto; }
    table { width:100%; border-collapse:collapse; font-size:12px; background:#FFFFFF; }
    thead { display:table-header-group; }
    tfoot { display:table-row-group; }
    tr { break-inside:avoid; page-break-inside:avoid; background:#FFFFFF; }
    th, td { border-bottom:1px solid #E2E8F0; padding:7px 6px; text-align:left; background:#FFFFFF; color:#0F172A; vertical-align:top; word-break:break-word; }
    th { font-size:10.5px; text-transform:uppercase; color:#334155; border-bottom:1px solid #CBD5E1; }
    .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
    .actions { text-align:right; margin-bottom:10px; }
    button { background:#0F172A; color:#FFFFFF; border:none; border-radius:8px; padding:8px 14px; font-weight:600; cursor:pointer; }
    footer { text-align:center; font-size:11.5px; color:#334155; margin-top:14px; border-top:1px solid #E2E8F0; padding-top:8px; break-inside:avoid; page-break-inside:avoid; }
    @page { size:A4 portrait; margin:10mm 12mm; }
    @media print { .actions { display:none !important; } body { background:#FFFFFF !important; } .wrap { padding:0; max-width:100%; } }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="actions"><button type="button" onclick="window.print()">Imprimir / Salvar PDF</button></div>
    <header>
      ${logoUrl ? `<img class="brand-logo" src="${e(logoUrl)}" alt="${e(companyDisplayName)}" />` : ''}
      <div class="brand">${e(companyDisplayName)} · Pós-Evento &amp; Fidelização</div>
      <h1>Relatório NPS &amp; Cashback — ${e(formatDateBR(params.todayIso))}</h1>
      ${params.printHeader?.trim() ? `<p style="margin:6px 0 0;font-size:12px;opacity:.92;white-space:pre-line;">${e(params.printHeader.trim())}</p>` : ''}
    </header>
    <div class="grid">
      <div class="kpi"><small>NPS Score</small><strong>${e(params.nps.npsScore)}</strong></div>
      <div class="kpi"><small>Nota média</small><strong>${e(params.nps.averageRating)}</strong></div>
      <div class="kpi"><small>Promotores (9–10)</small><strong>${e(params.nps.promoters)}</strong></div>
      <div class="kpi"><small>Detratores (0–6)</small><strong>${e(params.nps.detractors)}</strong></div>
    </div>
    <section class="card">
      <table>
        <thead><tr><th>Cliente</th><th>Nível</th><th class="num">Locações</th><th class="num">Total gasto</th><th class="num">Saldo</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5">Nenhum cliente elegível.</td></tr>'}</tbody>
      </table>
    </section>
    <footer>
      <div>${[companyDisplayName, params.company.endereco, params.company.telefone].filter(Boolean).map((item) => e(item)).join(' · ')}</div>
      ${params.printFooter?.trim() ? `<div style="margin-top:4px;white-space:pre-line;">${e(params.printFooter.trim())}</div>` : ''}
    </footer>
  </div>
</body>
</html>`;
}
