import { NavLink } from 'react-router-dom';
import { getStoredUser } from '../../utils/authStorage';
import { NAV_ITEMS, NavIcon } from './navConfig';

/**
 * Responsive navigation sidebar:
 * - Desktop: collapsible rail/full sidebar
 * - Mobile: slide-over drawer with backdrop
 */
export default function Sidebar({
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}) {
  // Stage 2 placeholder user fallback until Stage 4 AuthContext provides verified user data
  const user = getStoredUser() || {
    name: 'Stage 2 Preview',
    role: 'Shell Mode',
  };

  const renderLinks = (collapsed) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-4" aria-label="Main navigation">
      {collapsed && (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="mb-2 flex w-full items-center justify-center rounded-lg px-2 py-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <svg
            className="h-4 w-4 rotate-180"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
          </svg>
        </button>
      )}
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={onCloseMobile}
          title={collapsed ? item.label : undefined}
          aria-label={collapsed ? item.label : undefined}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-amber-500/15 text-amber-400 ring-1 ring-inset ring-amber-400/25'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            } ${collapsed ? 'justify-center px-2' : ''}`
          }
        >
          <NavIcon name={item.icon} />
          {!collapsed && (
            <span className="flex flex-1 items-center justify-between truncate">
              <span>{item.label}</span>
              {item.adminOnly && (
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                  Admin
                </span>
              )}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const brandBlock = (collapsed, showMobileClose = false) => (
    <div
      className={`flex h-16 shrink-0 items-center border-b border-slate-800 ${
        collapsed ? 'justify-center px-2' : 'justify-between px-4'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500 font-bold text-slate-950 shadow-sm">
          MP
        </div>
        {!collapsed && (
          <div className="min-w-0 truncate">
            <p className="text-sm font-bold tracking-tight text-white">MarketPulse</p>
            <p className="text-[11px] text-slate-400">Jewellery ERP ABM</p>
          </div>
        )}
      </div>

      {showMobileClose ? (
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation drawer"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
              clipRule="evenodd"
            />
          </svg>
        </button>
      ) : (
        !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:inline-flex"
          >
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
            </svg>
          </button>
        )
      )}
    </div>
  );

  const userFooter = (collapsed) => (
    <div className="border-t border-slate-800 p-3">
      <div className={`flex items-center gap-3 rounded-lg bg-slate-800/60 p-2 ${collapsed ? 'justify-center' : ''}`}>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-xs font-bold text-amber-400">
          {(user.name || 'U').charAt(0).toUpperCase()}
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">{user.name}</p>
            <p className="truncate text-[11px] text-slate-400">{user.role}</p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden shrink-0 flex-col bg-slate-900 text-slate-100 transition-all duration-200 lg:flex ${
          isCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        {brandBlock(isCollapsed, false)}
        {renderLinks(isCollapsed)}
        {userFooter(isCollapsed)}
      </aside>

      {/* Mobile drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-72 max-w-[80vw] flex-col bg-slate-900 text-slate-100 shadow-xl">
            {brandBlock(false, true)}
            {renderLinks(false)}
            {userFooter(false)}
          </aside>
        </div>
      )}
    </>
  );
}
