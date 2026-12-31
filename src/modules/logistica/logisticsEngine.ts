import type { CompanyInfo } from '../acesso/types';
import type { CatalogItem } from '../catalogo/types';
import { escapeHtml } from '../checklists/checklistEngine';
import type { RentalContract, RentalStatus } from '../locacao/types';
import { resolveCompanyDisplayName } from '../../config/brand.config';
import { getSafeCompanyLogoUrl } from '../../shared/utils/companyLogo';
import { formatDateBR, type LocalDate } from '../../shared/utils/dates';
import type { ConsolidatedLoadItem, FleetVehicle, LogisticsStop } from './types';

const IGNORED_STATUSES: ReadonlySet<RentalStatus> = new Set(['cancelada', 'rascunho']);

export function buildStopsForDate(params: {
  rentals: RentalContract[];
  catalog: CatalogItem[];
  targetDate: LocalDate;
  includeWeek?: boolean;
  weekEndDate?: LocalDate;
  todayIso: LocalDate;
}): LogisticsStop[] {
  const catalogById = new Map(params.catalog.map((c) => [c.id, c]));
  const stops: LogisticsStop[] = [];

  const inRange = (d: LocalDate) => {
    if (!params.includeWeek || !params.weekEndDate) return d === params.targetDate;
    return d >= params.targetDate && d <= params.weekEndDate;
  };

  for (const r of params.rentals) {
    if (IGNORED_STATUSES.has(r.status)) continue;

    const totalPecas = r.itens.reduce((s, i) => s + Math.max(0, i.quantidade), 0);
    const pesoEstimadoKg =
      Math.round(
        r.itens.reduce((s, i) => {
          const prod = catalogById.get(i.productId);
          const unitKg = typeof prod?.pesoKg === 'number' && Number.isFinite(prod.pesoKg) ? prod.pesoKg : 2.5;
          return s + Math.max(0, i.quantidade) * Math.max(0, unitKg);
        }, 0) * 10
      ) / 10;

    const itensResumo = r.itens
      .filter((i) => i.quantidade > 0)
      .map((i) => ({ nome: i.nome, codigo: i.codigo, quantidade: i.quantidade }));

    if (inRange(r.dataRetirada)) {
      stops.push({
        id: `${r.id}-entrega`,
        rentalId: r.id,
        numero: r.numero,
        kind: 'entrega',
        data: r.dataRetirada,
        horario: r.janelaEntrega || r.horaRetirada || '09:00',
        clienteNome: r.clienteNome,
        clienteTelefone: r.clienteTelefone,
        autorizadosResumo: r.autorizadosResumo,
        localEvento: r.localEvento,
        endereco: r.enderecoEntrega || r.localEvento || 'Endereço não informado',
        totalPecas,
        pesoEstimadoKg,
        atrasada: false,
        itensResumo,
      });
    }

    if (inRange(r.dataDevolucaoPrevista) || (r.dataDevolucaoPrevista < params.todayIso && r.status !== 'devolvida' && r.status !== 'finalizada' && !params.includeWeek && params.targetDate === params.todayIso)) {
      const atrasada =
        r.dataDevolucaoPrevista < params.todayIso &&
        r.status !== 'devolvida' &&
        r.status !== 'finalizada';
      stops.push({
        id: `${r.id}-coleta`,
        rentalId: r.id,
        numero: r.numero,
        kind: 'coleta',
        data: r.dataDevolucaoPrevista,
        horario: r.horaDevolucao || '10:00',
        clienteNome: r.clienteNome,
        clienteTelefone: r.clienteTelefone,
        autorizadosResumo: r.autorizadosResumo,
        localEvento: r.localEvento,
        endereco: r.enderecoEntrega || r.localEvento || 'Endereço não informado',
        totalPecas,
        pesoEstimadoKg,
        atrasada,
        itensResumo,
      });
    }
  }

  return stops.sort((a, b) => {
    if (a.atrasada !== b.atrasada) return a.atrasada ? -1 : 1;
    if (a.data !== b.data) return a.data.localeCompare(b.data);
    return a.horario.localeCompare(b.horario);
  });
}

export function applyCustomStopOrder(stops: LogisticsStop[], customOrder: string[]): LogisticsStop[] {
  if (customOrder.length === 0) return stops;
  const rank = new Map(customOrder.map((id, idx) => [id, idx]));
  return [...stops].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
}

export function consolidateDeliveryLoad(stops: LogisticsStop[]): ConsolidatedLoadItem[] {
  const map = new Map<string, ConsolidatedLoadItem>();
  for (const stop of stops) {
    if (stop.kind !== 'entrega') continue;
    for (const item of stop.itensResumo) {
      const key = `${item.codigo}|${item.nome}`;
      const existing = map.get(key);
      if (existing) {
        existing.quantidadeTotal += item.quantidade;
      } else {
        map.set(key, {
          codigo: item.codigo,
          nome: item.nome,
          quantidadeTotal: item.quantidade,
        });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.quantidadeTotal - a.quantidadeTotal);
}

export function computeRouteLoadStats(stops: LogisticsStop[], vehicle?: FleetVehicle) {
  const deliveries = stops.filter((s) => s.kind === 'entrega');
  const pickups = stops.filter((s) => s.kind === 'coleta');
  const deliveryPieces = deliveries.reduce((s, d) => s + d.totalPecas, 0);
  const deliveryWeightKg =
    Math.round(deliveries.reduce((s, d) => s + d.pesoEstimadoKg, 0) * 10) / 10;

  const weightUsagePercent =
    vehicle && vehicle.capacidadeKg > 0
      ? Math.round((deliveryWeightKg / vehicle.capacidadeKg) * 100)
      : 0;
  const piecesUsagePercent =
    vehicle && vehicle.maxPecas > 0
      ? Math.round((deliveryPieces / vehicle.maxPecas) * 100)
      : 0;

  const overloaded = Boolean(
    vehicle && (deliveryWeightKg > vehicle.capacidadeKg || deliveryPieces > vehicle.maxPecas)
  );

  return {
    totalStops: stops.length,
    deliveriesCount: deliveries.length,
    pickupsCount: pickups.length,
    deliveryPieces,
    deliveryWeightKg,
    weightUsagePercent,
    piecesUsagePercent,
    overloaded,
  };
}

export function buildGoogleMapsLink(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function buildDriverWhatsAppMessage(params: {
  company: CompanyInfo;
  date: LocalDate;
  motorista: string;
  vehicle?: FleetVehicle;
  stops: LogisticsStop[];
  observacoes: string;
}): string {
  const header = [
    `*Roteiro de Entregas e Coletas — ${resolveCompanyDisplayName(params.company.nomeFantasia)}*`,
    `Data: ${formatDateBR(params.date)}`,
    params.motorista ? `Motorista/Equipe: ${params.motorista}` : '',
    params.vehicle ? `Veículo: ${params.vehicle.nome} (${params.vehicle.placa})` : '',
    '',
    `*Paradas na ordem (${params.stops.length}):*`,
  ].filter(Boolean);

  const body = params.stops.map((s, idx) => {
    const tag = s.kind === 'entrega' ? '🚚 ENTREGA' : s.atrasada ? '🚨 COLETA ATRASADA' : '📦 COLETA';
    return `${idx + 1}. ${tag} · ${s.numero} (${s.horario})\n   ${s.clienteNome} — ${s.clienteTelefone}\n   End.: ${s.endereco}\n   Peças: ${s.totalPecas} un · Mapa: ${buildGoogleMapsLink(s.endereco)}`;
  });

  const footer = params.observacoes.trim() ? ['', `Obs.: ${params.observacoes.trim()}`] : [];
  return [...header, ...body, ...footer].join('\n');
}

export function buildManifestHtml(params: {
  company: CompanyInfo;
  date: LocalDate;
  motorista: string;
  vehicle?: FleetVehicle;
  stops: LogisticsStop[];
  consolidated: ConsolidatedLoadItem[];
  observacoes: string;
  printHeader?: string;
  printFooter?: string;
}): string {
  const e = escapeHtml;
  const loadRows = params.consolidated
    .map(
      (i) =>
        `<tr><td class="nowrap">${e(i.codigo)}</td><td>${e(i.nome)}</td><td class="num"><strong>${e(i.quantidadeTotal)}</strong></td><td class="chk">[ &nbsp; ]</td></tr>`
    )
    .join('');

  const stopCards = params.stops
    .map(
      (s, idx) => `
      <div class="stop">
        <div class="stop-head">
          <span class="badge ${s.kind}">${idx + 1}. ${s.kind === 'entrega' ? 'ENTREGA' : s.atrasada ? 'COLETA ATRASADA' : 'COLETA'}</span>
          <strong>${e(s.numero)} · ${e(s.horario)}</strong>
          <span class="muted nowrap">${e(s.totalPecas)} peças (~${e(s.pesoEstimadoKg)} kg)</span>
        </div>
        <p><strong>${e(s.clienteNome)}</strong> · ${e(s.clienteTelefone)}${s.autorizadosResumo ? ` · Autorizado: ${e(s.autorizadosResumo)}` : ''}</p>
        <p>Endereço: ${e(s.endereco)}</p>
        <p class="small">Itens: ${e(s.itensResumo.map((i) => `${i.quantidade}x ${i.nome}`).join(' · '))}</p>
        <div class="sign">Assinatura / Recebido por: _____________________________________ &nbsp; Hora: ____:____</div>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Romaneio de Carga — ${e(formatDateBR(params.date))}</title>
  <style>
    * { box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    body { font-family:Inter,system-ui,sans-serif; margin:0; background:#FFFFFF; color:#0F172A; font-size:12.5px; line-height:1.4; }
    .wrap { max-width:900px; margin:0 auto; padding:20px 16px 32px; background:#FFFFFF; }
    header { background:#FFFFFF; color:#0F172A; border:1px solid #CBD5E1; padding:16px 18px; border-radius:10px; margin-bottom:12px; break-inside:avoid; page-break-inside:avoid; overflow:visible; height:auto; }
    header h1 { margin:4px 0; font-size:20px; line-height:1.28; color:#0F172A; }
    header p { margin:0; font-size:12px; color:#334155; }
    .brand { font-size:11px; color:#334155; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
    .brand-logo { max-height:42px; max-width:160px; width:auto; height:auto; object-fit:contain; background:#FFFFFF; border-radius:6px; padding:2px 0; display:block; margin-bottom:6px; }
    .card { background:#FFFFFF; border:1px solid #CBD5E1; border-radius:10px; padding:14px 16px; margin-bottom:12px; overflow:visible; height:auto; }
    h2 { margin:0 0 10px; font-size:14px; color:#0F172A; border-bottom:1px solid #E2E8F0; padding-bottom:6px; break-after:avoid; page-break-after:avoid; }
    table { width:100%; border-collapse:collapse; font-size:12px; background:#FFFFFF; }
    thead { display:table-header-group; }
    tfoot { display:table-row-group; }
    tr { break-inside:avoid; page-break-inside:avoid; background:#FFFFFF; }
    th, td { border-bottom:1px solid #E2E8F0; padding:6px 6px; text-align:left; background:#FFFFFF; color:#0F172A; vertical-align:top; word-break:break-word; }
    th { font-size:10.5px; text-transform:uppercase; color:#334155; border-bottom:1px solid #CBD5E1; }
    .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
    .nowrap { white-space:nowrap; }
    .chk { text-align:center; width:64px; white-space:nowrap; }
    .stop { background:#FFFFFF; border:1px solid #CBD5E1; border-radius:8px; padding:11px 12px; margin-bottom:9px; break-inside:avoid; page-break-inside:avoid; overflow:visible; height:auto; }
    .stop-head { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:5px; }
    .badge { padding:2px 8px; border-radius:6px; font-size:10.5px; font-weight:700; background:#FFFFFF; color:#0F172A; border:1px solid #0F172A; white-space:nowrap; }
    .badge.entrega, .badge.coleta { background:#FFFFFF; color:#0F172A; border:1px solid #334155; }
    .muted { color:#334155; margin-left:auto; }
    .small { font-size:11.5px; color:#334155; }
    .stop p { margin:3px 0; }
    .sign { margin-top:9px; padding-top:7px; border-top:1px dashed #94A3B8; font-size:11px; color:#334155; }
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
      ${getSafeCompanyLogoUrl(params.company.logoDataUrl) ? `<img class="brand-logo" src="${e(getSafeCompanyLogoUrl(params.company.logoDataUrl))}" alt="${e(resolveCompanyDisplayName(params.company.nomeFantasia))}" />` : ''}
      <div class="brand">${e(resolveCompanyDisplayName(params.company.nomeFantasia))} · Romaneio de Expedição</div>
      <h1>Rota do dia ${e(formatDateBR(params.date))}</h1>
      <p>Motorista/Equipe: ${e(params.motorista || 'A definir')} · Veículo: ${e(params.vehicle ? `${params.vehicle.nome} (${params.vehicle.placa})` : 'Não definido')} · ${e(params.stops.length)} parada(s)</p>
      ${params.printHeader?.trim() ? `<p style="margin-top:6px;white-space:pre-line;">${e(params.printHeader.trim())}</p>` : ''}
    </header>
    ${params.consolidated.length > 0 ? `<section class="card"><h2>Carga consolidada para embarque (${e(params.consolidated.length)} item(ns))</h2><table><thead><tr><th class="nowrap">Código</th><th>Produto</th><th class="num">Qtd Total</th><th class="chk">OK</th></tr></thead><tbody>${loadRows}</tbody></table></section>` : ''}
    <section class="card"><h2>Sequência de paradas</h2>${stopCards || '<p class="small">Nenhuma parada programada para esta data.</p>'}</section>
    ${params.observacoes.trim() ? `<section class="card"><h2>Observações da rota</h2><p class="small">${e(params.observacoes.trim())}</p></section>` : ''}
    <footer>
      <div>${[resolveCompanyDisplayName(params.company.nomeFantasia), params.company.endereco, params.company.telefone].filter(Boolean).map((item) => e(item)).join(' · ')}</div>
      ${params.printFooter?.trim() ? `<div style="margin-top:4px;white-space:pre-line;">${e(params.printFooter.trim())}</div>` : ''}
    </footer>
  </div>
</body>
</html>`;
}
