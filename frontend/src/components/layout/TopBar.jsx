import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getCompanies } from '../../api/companies.api';
import { getContacts } from '../../api/contacts.api';
import apiClient from '../../api/client';
import { clearToken, getStoredUser } from '../../utils/authStorage';
import { Badge, SearchInput, useToast } from '../common';
import { INTENT_BADGE_VARIANT } from '../../utils/formatters';

/**
 * Persistent top bar with mobile drawer trigger, live global quick search
 * across Companies & Contacts, notifications bell shortcut, and profile/logout menu.
 */
export default function TopBar({ onOpenMobileMenu }) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState({ companies: [], contacts: [] });
  const searchBoxRef = useRef(null);

  const user = getStoredUser() || {
    name: 'MarketPulse User',
    email: '',
  };

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleGlobalSearch = useCallback(async (rawQuery) => {
    const q = rawQuery.trim();
    setSearchQuery(q);
    if (q.length < 2) {
      setResults({ companies: [], contacts: [] });
      setSearchOpen(false);
      return;
    }

    setSearching(true);
    setSearchOpen(true);
    try {
      const [compRes, contRes] = await Promise.all([
        getCompanies({ search: q, limit: 4 }),
        getContacts({ search: q, limit: 4 }),
      ]);
      setResults({
        companies: compRes.data?.data?.companies || [],
        contacts: contRes.data?.data?.contacts || [],
      });
    } catch {
      setResults({ companies: [], contacts: [] });
    } finally {
      setSearching(false);
    }
  }, []);

  const handleLogout = async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Client-side token removal still signs out cleanly
    }
    clearToken();
    setMenuOpen(false);
    showToast('Signed out successfully.', 'info');
    navigate('/login');
  };

  const hasResults = results.companies.length > 0 || results.contacts.length > 0;

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex flex-1 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        <div ref={searchBoxRef} className="relative hidden max-w-md flex-1 sm:block">
          <SearchInput
            placeholder="Quick search companies or contacts..."
            onSearch={handleGlobalSearch}
            delay={350}
            ariaLabel="Global quick search"
          />

          {searchOpen && searchQuery.length >= 2 && (
            <div className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
              {searching ? (
                <div className="px-4 py-3 text-xs text-slate-500">Searching accounts & contacts...</div>
              ) : !hasResults ? (
                <div className="px-4 py-3 text-xs text-slate-500">
                  No companies or contacts matching &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {results.companies.length > 0 && (
                    <div className="p-2">
                      <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        <span>Companies</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigate(`/companies?search=${encodeURIComponent(searchQuery)}`);
                          }}
                          className="text-amber-700 hover:underline"
                        >
                          View all →
                        </button>
                      </div>
                      {results.companies.map((c) => (
                        <button
                          key={c._id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigate(`/companies/${c._id}`);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">{c.name}</p>
                            <p className="truncate text-xs text-slate-500">{c.domain}</p>
                          </div>
                          <Badge variant={INTENT_BADGE_VARIANT[c.intentLevel] || 'neutral'} size="sm">
                            {c.intentLevel}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  )}

                  {results.contacts.length > 0 && (
                    <div className="p-2">
                      <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        <span>Contacts</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigate(`/contacts?search=${encodeURIComponent(searchQuery)}`);
                          }}
                          className="text-amber-700 hover:underline"
                        >
                          View all →
                        </button>
                      </div>
                      {results.contacts.map((ct) => (
                        <button
                          key={ct._id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            if (ct.companyId?._id) {
                              navigate(`/companies/${ct.companyId._id}`);
                            } else {
                              navigate(`/contacts?search=${encodeURIComponent(ct.email)}`);
                            }
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">
                              {ct.firstName} {ct.lastName}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {ct.jobTitle || ct.email}
                              {ct.companyId?.name ? ` • ${ct.companyId.name}` : ''}
                            </p>
                          </div>
                          {ct.isPrimary && (
                            <Badge variant="success" size="sm">
                              Primary
                            </Badge>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <Link
          to="/notifications"
          aria-label="View notifications"
          className="relative rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
            />
          </svg>
          <span
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500"
            title="Live Socket.IO badge connects in Stage 9"
          />
        </Link>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-amber-400">
              {(user.name || 'U').charAt(0).toUpperCase()}
            </span>
            <span className="hidden max-w-[120px] truncate md:inline">{user.name}</span>
            <svg className="h-4 w-4 text-slate-400" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 z-20 mt-2 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                <div className="border-b border-slate-100 px-4 py-2">
                  <p className="truncate text-xs font-semibold text-slate-900">{user.name}</p>
                  <p className="truncate text-xs text-slate-500">{user.email}</p>
                </div>
                <Link
                  to="/profile"
                  onClick={() => setMenuOpen(false)}
                  className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  My Profile
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="block w-full px-4 py-2 text-left text-sm text-rose-600 hover:bg-rose-50"
                >
                  Sign Out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
