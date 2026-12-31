import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Headset,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Truck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import {
  APP_VERSION,
  NAV_ITEMS,
  type NavItemDef,
  type NavRouteId,
  type SidebarTheme,
} from '../../design/tokens';
import { BRAND_CONFIG } from '../../config/brand.config';
import { BrandLogo } from '../brand/BrandLogo';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'locadecora_sidebar_collapsed_v1';
const SIDEBAR_OPEN_SECTION_STORAGE_KEY = 'locadecora_sidebar_open_section_v1';
const NONE_OPEN_MARKER = '__none__';

export type NavSectionId = NonNullable<NavItemDef['section']>;

export const SECTION_DISPLAY_META: Record<
  NavSectionId,
  { label: string; icon: LucideIcon }
> = {
  ATENDIMENTO: { label: 'Atendimento', icon: Headset },
  OPERAÇÃO: { label: 'Operação', icon: Truck },
  CATÁLOGO: { label: 'Catálogo', icon: Layers },
  FINANCEIRO: { label: 'Financeiro', icon: Wallet },
  ADMINISTRAÇÃO: { label: 'Administração', icon: ShieldCheck },
};

export interface SidebarSectionGroup {
  section: NavSectionId;
  items: NavItemDef[];
}

export interface SidebarLayoutGroups {
  topItems: NavItemDef[];
  sections: SidebarSectionGroup[];
  routeToSection: Partial<Record<NavRouteId, NavSectionId>>;
}

export function buildSidebarLayoutGroups(
  items: NavItemDef[],
  allowedRoutes?: Set<NavRouteId>
): SidebarLayoutGroups {
  const topItems: NavItemDef[] = [];
  const sectionBuckets = new Map<NavSectionId, NavItemDef[]>();
  const sectionOrder: NavSectionId[] = [];
  const routeToSection: Partial<Record<NavRouteId, NavSectionId>> = {};

  let currentSection: NavSectionId | undefined;

  for (const item of items) {
    if (item.section) {
      currentSection = item.section;
      if (!sectionBuckets.has(currentSection)) {
        sectionBuckets.set(currentSection, []);
        sectionOrder.push(currentSection);
      }
    }

    if (allowedRoutes && !allowedRoutes.has(item.id)) {
      continue;
    }

    if (!currentSection) {
      topItems.push(item);
    } else {
      routeToSection[item.id] = currentSection;
      sectionBuckets.get(currentSection)!.push(item);
    }
  }

  const sections: SidebarSectionGroup[] = [];
  for (const section of sectionOrder) {
    const groupItems = sectionBuckets.get(section) ?? [];
    if (groupItems.length > 0) {
      sections.push({ section, items: groupItems });
    }
  }

  return { topItems, sections, routeToSection };
}

export function resolveInitialOpenSection(
  activeRoute: NavRouteId,
  routeToSection: Partial<Record<NavRouteId, NavSectionId>>,
  sections: SidebarSectionGroup[],
  storedSection?: string | null
): NavSectionId | null {
  const activeSection = routeToSection[activeRoute];
  if (activeSection) return activeSection;

  if (storedSection === NONE_OPEN_MARKER) return null;

  if (storedSection && sections.some((g) => g.section === storedSection)) {
    return storedSection as NavSectionId;
  }

  return sections[0]?.section ?? null;
}

export function summarizeSectionBadges(
  items: NavItemDef[],
  badgeOverrides?: Partial<Record<NavRouteId, number>>
): { total: number; wine: number; green: number } {
  let wine = 0;
  let green = 0;

  for (const item of items) {
    const rawCount =
      badgeOverrides && typeof badgeOverrides[item.id] === 'number'
        ? badgeOverrides[item.id]!
        : item.badgeCount ?? 0;

    if (rawCount <= 0) continue;
    if (item.badgeTone === 'green') {
      green += rawCount;
    } else {
      wine += rawCount;
    }
  }

  return { total: wine + green, wine, green };
}

function readStoredSidebarCollapsed(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeStoredSidebarCollapsed(collapsed: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      SIDEBAR_COLLAPSED_STORAGE_KEY,
      collapsed ? 'true' : 'false'
    );
  } catch {
    // Ignore storage errors (private mode / restricted environments)
  }
}

function readStoredOpenSection(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(SIDEBAR_OPEN_SECTION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredOpenSection(section: NavSectionId | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      SIDEBAR_OPEN_SECTION_STORAGE_KEY,
      section ?? NONE_OPEN_MARKER
    );
  } catch {
    // Ignore storage errors
  }
}

const CollapsedLdBadge: React.FC<{
  isLight: boolean;
  customLogoUrl?: string | null;
}> = ({ isLight, customLogoUrl }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [customLogoUrl]);

  if (customLogoUrl && !imgFailed) {
    return (
      <div
        className="w-10 h-10 rounded-lg overflow-hidden flex items-center justify-center shrink-0"
        title={BRAND_CONFIG.productName}
      >
        <img
          src={customLogoUrl}
          alt={BRAND_CONFIG.productName}
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-contain block ${
            isLight ? 'mix-blend-multiply' : ''
          }`}
        />
      </div>
    );
  }

  const badgeBg = isLight ? '#0D2275' : '#0A1A5C';
  const ringStroke = isLight ? '#C9A24D' : '#E6C983';
  const monogramFill = isLight ? '#F8E3A3' : '#FFF0C4';

  return (
    <svg
      viewBox="0 0 64 64"
      className="w-10 h-10 shrink-0 drop-shadow-sm"
      role="img"
      aria-label={BRAND_CONFIG.productName}
    >
      <title>{BRAND_CONFIG.productName}</title>
      <defs>
        <linearGradient
          id="ldBadgeGradCollapsed"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stopColor={isLight ? '#163BB8' : '#122E92'} />
          <stop offset="100%" stopColor={badgeBg} />
        </linearGradient>
        <linearGradient
          id="ldGoldStrokeCollapsed"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stopColor="#FFF0C4" />
          <stop offset="50%" stopColor={ringStroke} />
          <stop offset="100%" stopColor="#B88E3B" />
        </linearGradient>
      </defs>
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="14"
        fill="url(#ldBadgeGradCollapsed)"
        stroke="url(#ldGoldStrokeCollapsed)"
        strokeWidth="2.5"
      />
      <rect
        x="8"
        y="8"
        width="48"
        height="48"
        rx="10"
        fill="none"
        stroke="url(#ldGoldStrokeCollapsed)"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <text
        x="32"
        y="41"
        textAnchor="middle"
        fill={monogramFill}
        fontFamily="Playfair Display, Georgia, serif"
        fontWeight="700"
        fontSize="26"
        letterSpacing="1"
      >
        LD
      </text>
    </svg>
  );
};

interface SidebarProps {
  activeRoute: NavRouteId;
  onSelectRoute: (route: NavRouteId) => void;
  theme: SidebarTheme;
  customLogoUrl?: string | null;
  allowedRoutes?: Set<NavRouteId>;
  badgeOverrides?: Partial<Record<NavRouteId, number>>;
  initialCollapsed?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  onSelectRoute,
  theme,
  customLogoUrl,
  allowedRoutes,
  badgeOverrides,
  initialCollapsed,
}) => {
  const isLight = theme === 'light';
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    typeof initialCollapsed === 'boolean'
      ? initialCollapsed
      : readStoredSidebarCollapsed()
  );

  const layoutGroups = useMemo(
    () => buildSidebarLayoutGroups(NAV_ITEMS, allowedRoutes),
    [allowedRoutes]
  );

  const [openSection, setOpenSection] = useState<NavSectionId | null>(() =>
    resolveInitialOpenSection(
      activeRoute,
      layoutGroups.routeToSection,
      layoutGroups.sections,
      readStoredOpenSection()
    )
  );

  // Auto-open the target section whenever activeRoute changes (e.g. Ctrl+K, alerts, dashboard shortcuts)
  useEffect(() => {
    const targetSection = layoutGroups.routeToSection[activeRoute];
    if (targetSection) {
      setOpenSection((prev) => {
        if (prev === targetSection) return prev;
        writeStoredOpenSection(targetSection);
        return targetSection;
      });
    }
  }, [activeRoute, layoutGroups.routeToSection]);

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      writeStoredSidebarCollapsed(next);
      return next;
    });
  };

  const handleToggleSection = (section: NavSectionId) => {
    setOpenSection((prev) => {
      const next = prev === section ? null : section;
      writeStoredOpenSection(next);
      return next;
    });
  };

  const renderNavItemButton = (item: NavItemDef, nested = false) => {
    const Icon = item.icon;
    const isActive = item.id === activeRoute;

    const count =
      badgeOverrides && typeof badgeOverrides[item.id] === 'number'
        ? badgeOverrides[item.id]
        : item.badgeCount;
    const hasBadge = typeof count === 'number' && count > 0;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectRoute(item.id)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={collapsed ? item.label : undefined}
        title={collapsed ? item.label : undefined}
        className={`group relative rounded-[0.625rem] flex items-center transition-all duration-150 active:scale-[0.985] cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#DFBC72] ${
          collapsed
            ? 'mx-auto w-11 h-9 px-0 justify-center'
            : `ld-compact-nav-item ${nested ? 'mx-0' : 'mx-2.5'} h-[1.82rem] px-2.5 justify-between gap-2 text-left`
        } ${
          isActive
            ? isLight
              ? 'bg-[#E8EEFC] text-[#163BB8] font-bold border border-[#D4E0FA]/90'
              : 'bg-gradient-to-r from-[#1E47D1] to-[#163BB8] text-white font-bold border border-[#DFBC72]/40 shadow-[0_4px_12px_rgba(14,39,128,0.45)]'
            : isLight
            ? 'text-[#2E3D66] font-medium hover:bg-[#F1F5FC] hover:text-[#163BB8]'
            : 'text-white/88 font-medium hover:bg-[#1E47D1]/30 hover:text-white'
        }`}
      >
        <span
          className={`flex items-center min-w-0 ${
            collapsed ? 'justify-center' : 'gap-2.5'
          }`}
        >
          <Icon
            className={`shrink-0 transition-transform duration-150 ${
              collapsed
                ? 'w-[1.12rem] h-[1.12rem]'
                : 'w-[1.02rem] h-[1.02rem] group-hover:translate-x-0.5'
            } ${
              isActive && !item.iconAccent
                ? isLight
                  ? 'text-[#163BB8]'
                  : 'text-[#F3DC9F]'
                : ''
            }`}
            strokeWidth={1.75}
            style={
              item.iconAccent && !(isActive && !isLight)
                ? { color: item.iconAccent }
                : undefined
            }
          />
          {!collapsed && (
            <span className="text-[0.84rem] leading-none truncate">
              {item.label}
            </span>
          )}
        </span>

        {hasBadge &&
          (collapsed ? (
            <span
              className={`absolute top-0 right-0 min-w-[1.12rem] h-[1.12rem] px-1 rounded-full text-white text-[0.58rem] font-bold flex items-center justify-center leading-none ld-tabular ring-1 ${
                isLight ? 'ring-white' : 'ring-[#0F246E]'
              }`}
              style={{
                backgroundColor:
                  item.badgeTone === 'green' ? '#22C55E' : '#B0185A',
              }}
            >
              {count}
            </span>
          ) : (
            <span
              className="w-[1.22rem] h-[1.22rem] rounded-full text-white text-[0.68rem] font-bold flex items-center justify-center shrink-0 ld-tabular"
              style={{
                backgroundColor:
                  item.badgeTone === 'green' ? '#22C55E' : '#B0185A',
              }}
            >
              {count}
            </span>
          ))}
      </button>
    );
  };

  return (
    <aside
      className={`ld-no-print h-screen ${
        collapsed ? 'w-[72px]' : 'w-[clamp(242px,15.8vw,318px)]'
      } shrink-0 flex flex-col select-none transition-[width,background-color,border-color,color] duration-200 ease-in-out ${
        isLight ? 'ld-sidebar-light' : 'ld-sidebar-dark'
      }`}
      aria-label="Menu principal"
    >
      {/* Header block: inline logo + toggle when expanded; stacked emblem + expand toggle when collapsed */}
      <div
        className={`ld-compact-logo-wrap shrink-0 w-full flex ${
          collapsed
            ? 'flex-col items-center justify-center gap-1.5 px-1 pt-2 pb-1.5'
            : 'items-center justify-between gap-1.5 px-2.5 pt-1.5 pb-1'
        }`}
      >
        {collapsed ? (
          <>
            <button
              type="button"
              onClick={handleToggleCollapse}
              aria-expanded={false}
              aria-label="Expandir barra lateral"
              title="Expandir menu"
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#DFBC72] ${
                isLight
                  ? 'text-[#5C6B92] hover:bg-[#E8EEFC] hover:text-[#163BB8]'
                  : 'text-[#DFBC72]/80 hover:bg-[#1E47D1]/35 hover:text-[#FFF2CC]'
              }`}
            >
              <PanelLeftOpen className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <CollapsedLdBadge isLight={isLight} customLogoUrl={customLogoUrl} />
          </>
        ) : (
          <>
            <div className="flex-1 min-w-0 flex items-center justify-center">
              <BrandLogo theme={theme} compact customImageUrl={customLogoUrl} />
            </div>
            <button
              type="button"
              onClick={handleToggleCollapse}
              aria-expanded={true}
              aria-label="Recolher barra lateral"
              title="Recolher menu"
              className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#DFBC72] ${
                isLight
                  ? 'text-[#5C6B92] hover:bg-[#E8EEFC] hover:text-[#163BB8]'
                  : 'text-[#DFBC72]/80 hover:bg-[#1E47D1]/35 hover:text-[#FFF2CC]'
              }`}
            >
              <PanelLeftClose className="w-4 h-4" strokeWidth={1.8} />
            </button>
          </>
        )}
      </div>

      {/* Navigation items: fixed essentials on top + smart accordion sections */}
      <nav
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-0 py-0.5 ld-sidebar-scroll ${
          isLight ? 'ld-sidebar-scroll-light' : 'ld-sidebar-scroll-dark'
        }`}
      >
        <div
          className={`flex flex-col justify-start pb-1.5 ${
            collapsed ? 'gap-1' : 'gap-[0.08rem]'
          }`}
        >
          {/* Pinned top routes (Painel, Assistente Offline, Agenda) */}
          {layoutGroups.topItems.map((item) => renderNavItemButton(item))}

          {collapsed ? (
            /* Icon-rail mode keeps all permitted icons 1-click reachable with subtle group separators */
            layoutGroups.sections.map((group) => (
              <React.Fragment key={group.section}>
                <div
                  className={`mx-3 my-1 border-t ${
                    isLight ? 'border-[#DCE3F2]/80' : 'border-[#DFBC72]/18'
                  }`}
                />
                {group.items.map((item) => renderNavItemButton(item))}
              </React.Fragment>
            ))
          ) : (
            /* Expanded mode uses smart single-section accordion so the sidebar fits cleanly without scrollbar */
            <>
              {layoutGroups.topItems.length > 0 && layoutGroups.sections.length > 0 && (
                <div
                  className={`mx-3 my-1 border-t ${
                    isLight ? 'border-[#DCE3F2]/80' : 'border-[#DFBC72]/15'
                  }`}
                />
              )}
              {layoutGroups.sections.map((group) => {
                const isOpen = openSection === group.section;
                const containsActive = group.items.some((i) => i.id === activeRoute);
                const badges = summarizeSectionBadges(group.items, badgeOverrides);
                const sectionMeta = SECTION_DISPLAY_META[group.section];
                const SectionIcon = sectionMeta.icon;
                const panelId = `ld-sidebar-section-${group.section
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-')}`;

                return (
                  <div key={group.section} className="flex flex-col shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleSection(group.section)}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      className={`ld-compact-section mx-2.5 px-2.5 py-1.5 mt-1 min-h-[2.15rem] rounded-[0.68rem] border flex items-center justify-between gap-2 text-left transition-all duration-150 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#DFBC72] ${
                        isOpen
                          ? isLight
                            ? 'bg-[#EEF3FE] border-[#C6D6FA] text-[#163BB8] shadow-[0_1px_3px_rgba(22,59,184,0.07)]'
                            : 'bg-[#1A3B9E]/75 border-[#DFBC72]/45 text-[#F6DF9F] shadow-[0_4px_12px_rgba(7,19,66,0.35)]'
                          : containsActive
                          ? isLight
                            ? 'bg-[#E8EEFC] border-[#B8CCF8] text-[#163BB8]'
                            : 'bg-[#1B3D9E]/80 border-[#DFBC72]/50 text-[#FFF2CC]'
                          : isLight
                          ? 'bg-[#F7F9FE] border-[#E3EAF8] text-[#1E2E58] hover:bg-[#EDF2FD] hover:border-[#C9D8FA] hover:text-[#163BB8]'
                          : 'bg-[#12297A]/55 border-[#DFBC72]/18 text-[#EAF0FF] hover:bg-[#1938A3]/70 hover:border-[#DFBC72]/40 hover:text-[#FFF4D1]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <SectionIcon
                          className={`w-[1.08rem] h-[1.08rem] shrink-0 transition-colors duration-150 ${
                            isOpen || containsActive
                              ? isLight
                                ? 'text-[#163BB8]'
                                : 'text-[#F3DC9F]'
                              : isLight
                              ? 'text-[#4B6196]'
                              : 'text-[#DFBC72]/85'
                          }`}
                          strokeWidth={1.85}
                        />
                        <span className="text-[0.88rem] font-semibold tracking-[-0.01em] leading-none truncate">
                          {sectionMeta.label}
                        </span>
                      </span>

                      <span className="flex items-center gap-1.5 shrink-0">
                        {!isOpen && badges.total > 0 && (
                          <span className="flex items-center gap-1 shrink-0">
                            {badges.wine > 0 && (
                              <span
                                className="min-w-[1.12rem] h-[1.12rem] px-1 rounded-full text-white text-[0.64rem] font-bold flex items-center justify-center leading-none ld-tabular"
                                style={{ backgroundColor: '#B0185A' }}
                                title={`${badges.wine} pendência(s) em ${sectionMeta.label}`}
                              >
                                {badges.wine}
                              </span>
                            )}
                            {badges.green > 0 && (
                              <span
                                className="min-w-[1.12rem] h-[1.12rem] px-1 rounded-full text-white text-[0.64rem] font-bold flex items-center justify-center leading-none ld-tabular"
                                style={{ backgroundColor: '#22C55E' }}
                                title={`${badges.green} conversa(s) em ${sectionMeta.label}`}
                              >
                                {badges.green}
                              </span>
                            )}
                          </span>
                        )}
                        <ChevronDown
                          className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                            isOpen ? 'rotate-0' : '-rotate-90'
                          } ${
                            isOpen || containsActive
                              ? isLight
                                ? 'text-[#163BB8]'
                                : 'text-[#F3DC9F]'
                              : isLight
                              ? 'text-[#6A79A0]'
                              : 'text-[#A7B5DC]'
                          }`}
                          strokeWidth={2}
                        />
                      </span>
                    </button>

                    {isOpen && (
                      <div
                        id={panelId}
                        className={`ml-[1.35rem] mr-2.5 pl-2 border-l flex flex-col gap-[0.06rem] pt-1 pb-1 ${
                          isLight ? 'border-[#D5E0F5]' : 'border-[#DFBC72]/25'
                        }`}
                      >
                        {group.items.map((item) => renderNavItemButton(item, true))}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </nav>

      {/* Subtle footer version (fixed at bottom) */}
      <div
        title={collapsed ? `${BRAND_CONFIG.productName} v${APP_VERSION}` : undefined}
        className={`py-1.5 text-center shrink-0 whitespace-nowrap overflow-hidden ${
          collapsed ? 'px-1 text-[0.64rem]' : 'px-4 text-[0.68rem]'
        } ${isLight ? 'text-[#7C88A8]' : 'text-[#DFBC72]/65'}`}
      >
        {collapsed ? `v${APP_VERSION}` : `${BRAND_CONFIG.productName} v${APP_VERSION}`}
      </div>
    </aside>
  );
};

