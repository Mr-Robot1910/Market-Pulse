import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { extractApiErrorMessage } from '../api/auth.api';
import { getCompanies } from '../api/companies.api';
import { deleteContact, getContacts } from '../api/contacts.api';
import { Badge, Button, Modal, SearchInput, Table, useToast } from '../components/common';
import ContactFormModal from '../components/contacts/ContactFormModal';
import { PageHeader } from '../components/layout/PageShellCard';
import { getStoredUser } from '../utils/authStorage';
import { canWriteContacts } from '../utils/formatters';

export default function ContactsPage() {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const currentUser = getStoredUser();
  const canWrite = canWriteContacts(currentUser?.role);

  const initialSearch = searchParams.get('search') || '';
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [companyId, setCompanyId] = useState('');
  const [primaryFilter, setPrimaryFilter] = useState('');
  const [page, setPage] = useState(1);

  const [contacts, setContacts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const urlSearch = searchParams.get('search') || '';
    if (urlSearch !== searchTerm) {
      setSearchTerm(urlSearch);
      setPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setFetchError('');
    try {
      const params = { page, limit: 10 };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (companyId) params.companyId = companyId;
      if (primaryFilter) params.isPrimary = primaryFilter;

      const res = await getContacts(params);
      const data = res.data?.data || {};
      setContacts(data.contacts || []);
      setTotal(data.total ?? 0);
      setTotalPages(Math.max(1, data.totalPages || 1));
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Failed to load contacts.');
      setFetchError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [page, searchTerm, companyId, primaryFilter, showToast]);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    let active = true;
    getCompanies({ limit: 100, isArchived: 'false' })
      .then((res) => {
        if (active) setCompanies(res.data?.data?.companies || []);
      })
      .catch(() => {
        // Non-blocking: filter dropdown simply stays empty if companies fail to load
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSearch = useCallback((val) => {
    setSearchTerm((prev) => {
      if (prev === val) return prev;
      setPage(1);
      return val;
    });
  }, []);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteContact(deleteTarget._id);
      showToast(
        `Removed ${deleteTarget.firstName} ${deleteTarget.lastName} from contacts.`,
        'success'
      );
      setDeleteTarget(null);
      loadContacts();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Unable to delete contact.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'Contact',
      render: (row) => (
        <div className="flex items-center gap-2">
          <div>
            <p className="font-semibold text-slate-900">
              {row.firstName} {row.lastName}
            </p>
            <p className="text-xs text-slate-500">
              {row.jobTitle || '—'}
              {row.department ? ` • ${row.department}` : ''}
            </p>
          </div>
          {row.isPrimary && <Badge variant="success" size="sm">Primary</Badge>}
        </div>
      ),
    },
    {
      key: 'companyId',
      label: 'Company',
      render: (row) =>
        row.companyId ? (
          <Link
            to={`/companies/${row.companyId._id}`}
            className="font-medium text-amber-700 hover:underline"
          >
            {row.companyId.name}
          </Link>
        ) : (
          '—'
        ),
    },
    {
      key: 'email',
      label: 'Email & Phone',
      render: (row) => (
        <div>
          <p className="text-slate-800">{row.email}</p>
          <p className="text-xs text-slate-500">{row.phone || 'No phone'}</p>
        </div>
      ),
    },
    {
      key: 'linkedInUrl',
      label: 'LinkedIn',
      render: (row) =>
        row.linkedInUrl ? (
          <a
            href={row.linkedInUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-sky-700 hover:underline"
          >
            Profile
          </a>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    ...(canWrite
      ? [
          {
            key: 'actions',
            label: 'Actions',
            render: (row) => (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditingContact(row);
                    setFormModalOpen(true);
                  }}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-600 hover:bg-rose-50"
                  onClick={() => setDeleteTarget(row)}
                >
                  Delete
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const hasFilters = Boolean(searchTerm.trim() || companyId || primaryFilter);

  return (
    <div>
      <PageHeader
        title="Contacts"
        subtitle="Decision-makers (owners, finance heads, inventory & IT leads) linked to target companies."
        roleNote={
          currentUser?.role === 'MarketingManager'
            ? 'Read-Only Directory'
            : currentUser?.role === 'SalesRep'
              ? 'Assigned Accounts CRUD'
              : 'Full Contacts CRUD'
        }
        actions={
          canWrite ? (
            <Button
              variant="primary"
              onClick={() => {
                setEditingContact(null);
                setFormModalOpen(true);
              }}
            >
              + Add Contact
            </Button>
          ) : null
        }
      />

      <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-3">
          <SearchInput
            value={searchTerm}
            placeholder="Search by name, email, or job title..."
            onSearch={handleSearch}
            ariaLabel="Search contacts"
          />

          <select
            aria-label="Filter by company"
            value={companyId}
            onChange={(e) => {
              setCompanyId(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="">All Companies</option>
            {companies.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by primary contact"
            value={primaryFilter}
            onChange={(e) => {
              setPrimaryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="">All Contact Tiers</option>
            <option value="true">Primary Decision-Makers Only</option>
            <option value="false">Secondary Contacts Only</option>
          </select>
        </div>

        {hasFilters && (
          <div className="mt-3 flex justify-end border-t border-slate-100 pt-2.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setCompanyId('');
                setPrimaryFilter('');
                setPage(1);
              }}
              className="font-medium text-amber-700 hover:text-amber-800"
            >
              Reset filters
            </button>
          </div>
        )}
      </div>

      {fetchError && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{fetchError}</span>
          <Button size="sm" variant="secondary" onClick={loadContacts}>
            Retry
          </Button>
        </div>
      )}

      <Table
        columns={columns}
        data={contacts}
        keyField="_id"
        loading={loading}
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
        emptyMessage="No contacts match your filters."
      />

      <ContactFormModal
        isOpen={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingContact(null);
        }}
        initialContact={editingContact}
        companies={companies}
        onSaved={() => loadContacts()}
      />

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        size="sm"
        title="Delete Contact"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleConfirmDelete}>
              Delete Contact
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Permanently remove{' '}
          <strong>
            {deleteTarget?.firstName} {deleteTarget?.lastName}
          </strong>{' '}
          ({deleteTarget?.email})?
        </p>
      </Modal>
    </div>
  );
}
