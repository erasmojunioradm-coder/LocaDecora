import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS, type NavRouteId } from '../src/design/tokens';
import {
  buildSidebarLayoutGroups,
  resolveInitialOpenSection,
  Sidebar,
  summarizeSectionBadges,
} from '../src/components/layout/Sidebar';

describe('Sidebar — Acordeão inteligente de seções', () => {
  it('agrupa rotas fixas no topo e preserva todas as 5 seções mesmo quando parte das rotas é filtrada', () => {
    const full = buildSidebarLayoutGroups(NAV_ITEMS);
    expect(full.topItems.map((i) => i.id)).toEqual(['painel', 'assistente', 'agenda']);
    expect(full.sections.map((s) => s.section)).toEqual([
      'ATENDIMENTO',
      'OPERAÇÃO',
      'CATÁLOGO',
      'FINANCEIRO',
      'ADMINISTRAÇÃO',
    ]);
    expect(full.routeToSection.patrimonio).toBe('OPERAÇÃO');
    expect(full.routeToSection.whatsapp).toBe('ATENDIMENTO');

    // Simula papel sem acesso ao primeiro item de ATENDIMENTO ('locacao') e CATÁLOGO ('produtos')
    const restricted = new Set<NavRouteId>(['painel', 'orcamentos', 'patrimonio', 'kits']);
    const filtered = buildSidebarLayoutGroups(NAV_ITEMS, restricted);
    expect(filtered.topItems.map((i) => i.id)).toEqual(['painel']);
    expect(filtered.sections.map((s) => s.section)).toEqual([
      'ATENDIMENTO',
      'OPERAÇÃO',
      'CATÁLOGO',
    ]);
    expect(filtered.sections[0].items.map((i) => i.id)).toEqual(['orcamentos']);
    expect(filtered.sections[1].items.map((i) => i.id)).toEqual(['patrimonio']);
    expect(filtered.sections[2].items.map((i) => i.id)).toEqual(['kits']);
  });

  it('abre automaticamente a seção da rota ativa ou respeita preferência salva quando em rota fixa do topo', () => {
    const groups = buildSidebarLayoutGroups(NAV_ITEMS);

    expect(
      resolveInitialOpenSection('patrimonio', groups.routeToSection, groups.sections, 'ATENDIMENTO')
    ).toBe('OPERAÇÃO');

    expect(
      resolveInitialOpenSection('financeiro', groups.routeToSection, groups.sections, null)
    ).toBe('FINANCEIRO');

    expect(
      resolveInitialOpenSection('painel', groups.routeToSection, groups.sections, 'CATÁLOGO')
    ).toBe('CATÁLOGO');

    expect(
      resolveInitialOpenSection('painel', groups.routeToSection, groups.sections, '__none__')
    ).toBeNull();

    expect(
      resolveInitialOpenSection('agenda', groups.routeToSection, groups.sections, null)
    ).toBe('ATENDIMENTO');
  });

  it('soma corretamente os contadores (badges) por seção fechada considerando overrides', () => {
    const groups = buildSidebarLayoutGroups(NAV_ITEMS);
    const atendimento = groups.sections.find((s) => s.section === 'ATENDIMENTO')!;
    const operacao = groups.sections.find((s) => s.section === 'OPERAÇÃO')!;

    const summary = summarizeSectionBadges(atendimento.items, {
      locacao: 2,
      whatsapp: 4,
    });
    expect(summary).toEqual({ total: 6, wine: 2, green: 4 });

    const opSummary = summarizeSectionBadges(operacao.items, {
      etapas: 5,
    });
    expect(opSummary).toEqual({ total: 5, wine: 5, green: 0 });
  });

  it('renderiza somente a seção ativa expandida em SSR e exibe contadores agregados nas seções recolhidas', () => {
    const htmlPatrimonio = renderToStaticMarkup(
      React.createElement(Sidebar, {
        activeRoute: 'patrimonio',
        onSelectRoute: () => {},
        theme: 'light',
        badgeOverrides: { locacao: 2, whatsapp: 4, etapas: 5 },
      })
    );

    // Top fixo sempre visível
    expect(htmlPatrimonio).toContain('Painel');
    expect(htmlPatrimonio).toContain('Assistente Offline');
    expect(htmlPatrimonio).toContain('Agenda');

    // Cabeçalhos em Title Case com destaque e seção OPERAÇÃO aberta
    expect(htmlPatrimonio).toContain('Atendimento');
    expect(htmlPatrimonio).toContain('Operação');
    expect(htmlPatrimonio).toContain('Catálogo');
    expect(htmlPatrimonio).toContain('Patrimônio');
    expect(htmlPatrimonio).toContain('Estoque');
    expect(htmlPatrimonio).toContain('Rotas &amp; Romaneio');
    expect(htmlPatrimonio).toContain('aria-expanded="true"');

    // Outras seções recolhidas -> subitens ocultos e badges resumidos no cabeçalho de Atendimento (2 e 4)
    expect(htmlPatrimonio).not.toContain('Produtos e serviços');
    expect(htmlPatrimonio).not.toContain('Lucro &amp; Precificação');
    expect(htmlPatrimonio).toContain('2 pendência(s) em Atendimento');
    expect(htmlPatrimonio).toContain('4 conversa(s) em Atendimento');

    // Modo compacto (icon-rail) continua renderizando sem cabeçalhos de acordeão e preserva tema escuro
    const htmlCollapsedDark = renderToStaticMarkup(
      React.createElement(Sidebar, {
        activeRoute: 'patrimonio',
        onSelectRoute: () => {},
        theme: 'dark',
        initialCollapsed: true,
        badgeOverrides: { locacao: 2, whatsapp: 4, etapas: 5 },
      })
    );
    expect(htmlCollapsedDark).toContain('aria-label="Patrimônio"');
    expect(htmlCollapsedDark).toContain('aria-label="Locação (Contrato)"');
    expect(htmlCollapsedDark).not.toContain('Atendimento');
  });
});
