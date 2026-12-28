import React, { useEffect, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import {
  APP_VERSION,
  NAV_ITEMS,
  type NavRouteId,
  type SidebarTheme,
} from '../../design/tokens';
import { BRAND_CONFIG } from '../../config/brand.config';
import { BrandLogo } from '../brand/BrandLogo';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'locadecora_sidebar_collapsed_v1';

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
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  onSelectRoute,
  theme,
  customLogoUrl,
  allowedRoutes,
  badgeOverrides,
}) => {
  const isLight = theme === 'light';
  const [collapsed, setCollapsed] = useState<boolean>(readStoredSidebarCollapsed);

  const visibleItems = allowedRoutes
    ? NAV_ITEMS.filter((item) => allowedRoutes.has(item.id))
    : NAV_ITEMS;

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      writeStoredSidebarCollapsed(next);
      return next;
    });
  };

  let lastSectionShown: string | undefined;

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

      {/* Scrollable navigation items (respects user permissions, never clips bottom links) */}
      <nav
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-0 py-0.5 ld-sidebar-scroll ${
          isLight ? 'ld-sidebar-scroll-light' : 'ld-sidebar-scroll-dark'
        }`}
      >
        <div
          className={`flex flex-col justify-start pb-1.5 ${
            collapsed ? 'gap-1' : 'gap-[0.06rem]'
          }`}
        >
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeRoute;
            const showSection =
              Boolean(item.section) && item.section !== lastSectionShown;
            if (item.section) lastSectionShown = item.section;

            const count =
              badgeOverrides && typeof badgeOverrides[item.id] === 'number'
                ? badgeOverrides[item.id]
                : item.badgeCount;
            const hasBadge = typeof count === 'number' && count > 0;

            return (
              <React.Fragment key={item.id}>
                {!collapsed && showSection && (
                  <div
                    className={`ld-compact-section px-5 pt-1.5 pb-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.08em] shrink-0 ${
                      isLight ? 'text-[#7C88A8]' : 'text-[#A7B5DC]'
                    }`}
                  >
                    {item.section}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onSelectRoute(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  className={`group relative rounded-[0.625rem] flex items-center transition-all duration-150 active:scale-[0.985] cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#DFBC72] ${
                    collapsed
                      ? 'mx-auto w-11 h-9 px-0 justify-center'
                      : 'ld-compact-nav-item mx-2.5 h-[1.82rem] px-2.5 justify-between gap-2 text-left'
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
                        className={`absolute top-0.5 right-0.5 min-w-[1.02rem] h-[1.02rem] px-1 rounded-full text-white text-[0.58rem] font-bold flex items-center justify-center leading-none ld-tabular ring-1 ${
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
              </React.Fragment>
            );
          })}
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
