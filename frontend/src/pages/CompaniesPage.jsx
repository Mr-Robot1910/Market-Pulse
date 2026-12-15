import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { extractApiErrorMessage } from '../api/auth.api';
import {
  archiveCompany,
  getCompanies,
  getCompanyAssignees,
  updateCompany,
} from '../api/companies.api';
import { Badge, Button, Modal, SearchInput, Table, useToast } from '../components/common';
import CompanyFormModal from '../components/companies/CompanyFormModal';
import { PageHeader } from '../components/layout/PageShellCard';
import { getStoredUser } from '../utils/authStorage';
import {
  COMPANY_SIZES,
  COMPANY_STATUSES,
  COMPANY_STATUS_VARIANT,
  INTENT_BADGE_VARIANT,
  INTENT_LEVELS,
  canWriteCompanies,
  formatInrCurrency,
} from '../utils/formatters';

export default function CompaniesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const currentUser = getStoredUser();
  const canWrite = canWriteCompanies(currentUser?.role);

  const initialSearch = searchParams.get('search') || '';
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [intentLevel, setIntentLevel] = useState('');
  const [status, setStatus] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [companies, setCompanies] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  const [assignees, setAssignees] = useState([]);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    const urlSearch = searchParams.get('search') || '';
    if (urlSearch !== searchTerm) {
      setSearchTerm(urlSearch);
      setPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setFetchError('');
    try {
      const params = {
        page,
        limit: 10,
        sortBy,
        sortOrder,
        isArchived: showArchived ? 'true' : 'false',
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (intentLevel) params.intentLevel = intentLevel;
      if (status) params.status = status;
      if (companySize) params.companySize = companySize;

      const res = await getCompanies(params);
      const data = res.data?.data || {};
      setCompanies(data.companies || []);
      setTotal(data.total ?? 0);
      setTotalPages(Math.max(1, data.totalPages || 1));
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Failed to load companies.');
      setFetchError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, sortOrder, showArchived, searchTerm, intentLevel, status, companySize, showToast]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    if (!canWrite) return undefined;
    let active = true;
    getCompanyAssignees()
      .then((res) => {
        if (active) setAssignees(res.data?.data || []);
      })
      .catch(() => {
        // Non-blocking: modal still allows leaving owner unassigned
      });
    return () => {
      active = false;
    };
  }, [canWrite]);

  const handleSearch = useCallback((val) => {
    setSearchTerm((prev) => {
      if (prev === val) return prev;
      setPage(1);
      return val;
    });
  }, []);

  const handleResetFilters = () => {
    setSearchTerm('');
    setIntentLevel('');
    setStatus('');
    setCompanySize('');
    setShowArchived(false);
    setSortBy('createdAt');
    setSortOrder('desc');
    setPage(1);
  };

  const handleConfirmArchiveToggle = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      if (archiveTarget.isArchived) {
        await updateCompany(archiveTarget._id, { isArchived: false });
        showToast(`${archiveTarget.name} restored to active accounts.`, 'success');
      } else {
        await archiveCompany(archiveTarget._id);
        showToast(`${archiveTarget.name} archived.`, 'success');
      }
      setArchiveTarget(null);
      loadCompanies();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Unable to update archive status.'), 'error');
    } finally {
      setArchiving(false);
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'Company',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">
            {row.domain}
            {row.city ? ` • ${row.city}${row.state ? `, ${row.state}` : ''}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'companySize',
      label: 'Size & Revenue',
      render: (row) => (
        <div>
          <p className="text-slate-800">{row.companySize || '—'}</p>
          <p className="text-xs text-slate-500">{formatInrCurrency(row.annualRevenue)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <Badge variant={COMPANY_STATUS_VARIANT[row.status] || 'neutral'}>{row.status}</Badge>
          {row.isArchived && <Badge variant="warning">Archived</Badge>}
        </div>
      ),
    },
    {
      key: 'intentScore',
      label: 'Buying Intent',
      render: (row) => {
        const score = Number(row.intentScore) || 0;
        const level = row.intentLevel || 'Low';
        return (
          <div className="flex items-center gap-2.5">
            <Badge variant={INTENT_BADGE_VARIANT[level] || 'neutral'}>
              {level} ({score})
            </Badge>
            <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 xl:block">
              <div
                className={`h-full rounded-full ${
                  level === 'High'
                    ? 'bg-rose-500'
                    : level === 'Medium'
                      ? 'bg-amber-500'
                      : 'bg-sky-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: 'assignedTo',
      label: 'Owner',
      render: (row) => (
        <span className="text-slate-700">{row.assignedTo?.name || 'Unassigned'}</span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigate(`/companies/${row._id}`)}
          >
            View
          </Button>
          {canWrite && (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditingCompany(row);
                  setFormModalOpen(true);
                }}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className={row.isArchived ? 'text-emerald-700 hover:bg-emerald-50' : 'text-rose-600 hover:bg-rose-50'}
                onClick={() => setArchiveTarget(row)}
              >
                {row.isArchived ? 'Restore' : 'Archive'}
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    Boolean(intentLevel) ||
    Boolean(status) ||
    Boolean(companySize) ||
    showArchived;

  return (
    <div>
      <PageHeader
        title="Companies"
        subtitle="Target jewellery businesses, buying-intent tiers, and account ownership."
        roleNote={
          currentUser?.role === 'SalesRep'
            ? 'Assigned Accounts (Read)'
            : canWrite
              ? 'Full Account CRUD'
              : 'Read-Only View'
        }
        actions={
          canWrite ? (
            <Button
              variant="primary"
              onClick={() => {
                setEditingCompany(null);
                setFormModalOpen(true);
              }}
            >
              + Add Company
            </Button>
          ) : null
        }
      />

      <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <SearchInput
              value={searchTerm}
              placeholder="Search companies by name..."
              onSearch={handleSearch}
              ariaLabel="Search companies"
            />
          </div>

          <select
            aria-label="Filter by intent level"
            value={intentLevel}
            onChange={(e) => {
              setIntentLevel(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="">All Intent Levels</option>
            {INTENT_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl} Intent
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {COMPANY_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by company size"
            value={companySize}
            onChange={(e) => {
              setCompanySize(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="">All Sizes</option>
            {COMPANY_SIZES.map((sz) => (
              <option key={sz} value={sz}>
                {sz} employees
              </option>
            ))}
          </select>

          <select
            aria-label="Sort companies"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, dir] = e.target.value.split(':');
              setSortBy(field);
              setSortOrder(dir);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="createdAt:desc">Newest First</option>
            <option value="intentScore:desc">Highest Intent Score</option>
            <option value="annualRevenue:desc">Highest Revenue</option>
            <option value="createdAt:asc">Oldest First</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => {
                setShowArchived(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
            />
            <span>Show archived companies only</span>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="font-medium text-amber-700 hover:text-amber-800"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {fetchError && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{fetchError}</span>
          <Button size="sm" variant="secondary" onClick={loadCompanies}>
            Retry
          </Button>
        </div>
      )}

      <Table
        columns={columns}
        data={companies}
        keyField="_id"
        loading={loading}
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
        onRowClick={(row) => navigate(`/companies/${row._id}`)}
        emptyMessage={
          showArchived
            ? 'No archived companies found.'
            : 'No target companies match your current filters.'
        }
      />

      <CompanyFormModal
        isOpen={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingCompany(null);
        }}
        initialCompany={editingCompany}
        assignees={assignees}
        onSaved={() => loadCompanies()}
      />

      <Modal
        isOpen={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        size="sm"
        title={archiveTarget?.isArchived ? 'Restore Company' : 'Archive Company'}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setArchiveTarget(null)}
              disabled={archiving}
            >
              Cancel
            </Button>
            <Button
              variant={archiveTarget?.isArchived ? 'primary' : 'danger'}
              loading={archiving}
              onClick={handleConfirmArchiveToggle}
            >
              {archiveTarget?.isArchived ? 'Restore Account' : 'Archive Account'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          {archiveTarget?.isArchived ? (
            <>
              Restore <strong>{archiveTarget?.name}</strong> back to active target accounts?
            </>
          ) : (
            <>
              Archive <strong>{archiveTarget?.name}</strong>? Historical leads, contacts, and
              activities are preserved, and the account is hidden from active views.
            </>
          )}
        </p>
      </Modal>
    </div>
  );
}
