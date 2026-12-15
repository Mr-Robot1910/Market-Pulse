import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { extractApiErrorMessage } from '../api/auth.api';
import {
  archiveCompany,
  getCompanyAssignees,
  getCompanyById,
  updateCompany,
} from '../api/companies.api';
import { deleteContact, getContacts } from '../api/contacts.api';
import { Badge, Button, Loader, Modal, useToast } from '../components/common';
import CompanyFormModal from '../components/companies/CompanyFormModal';
import ContactFormModal from '../components/contacts/ContactFormModal';
import { getStoredUser } from '../utils/authStorage';
import {
  COMPANY_STATUS_VARIANT,
  INTENT_BADGE_VARIANT,
  canWriteCompanies,
  canWriteContacts,
  formatInrCurrency,
  formatShortDate,
} from '../utils/formatters';

const TABS = ['Contacts', 'Activity Timeline', 'Leads', 'Tasks', 'Campaigns'];

export default function CompanyDetailPage() {
  const { id } = useParams();
  const { showToast } = useToast();
  const currentUser = getStoredUser();
  const canEditCompany = canWriteCompanies(currentUser?.role);
  const canEditContacts = canWriteContacts(currentUser?.role);

  const [activeTab, setActiveTab] = useState('Contacts');
  const [company, setCompany] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editCompanyOpen, setEditCompanyOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [deleteContactTarget, setDeleteContactTarget] = useState(null);
  const [deletingContact, setDeletingContact] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [companyRes, contactsRes] = await Promise.all([
        getCompanyById(id),
        getContacts({ companyId: id, limit: 50 }),
      ]);
      setCompany(companyRes.data?.data || null);
      setContacts(contactsRes.data?.data?.contacts || []);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load company details.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!canEditCompany) return undefined;
    let active = true;
    getCompanyAssignees()
      .then((res) => {
        if (active) setAssignees(res.data?.data || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canEditCompany]);

  const handleArchiveToggle = async () => {
    if (!company) return;
    setArchiving(true);
    try {
      if (company.isArchived) {
        await updateCompany(company._id, { isArchived: false });
        showToast(`${company.name} restored.`, 'success');
      } else {
        await archiveCompany(company._id);
        showToast(`${company.name} archived.`, 'success');
      }
      setArchiveConfirmOpen(false);
      loadDetail();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Unable to update archive status.'), 'error');
    } finally {
      setArchiving(false);
    }
  };

  const handleDeleteContact = async () => {
    if (!deleteContactTarget) return;
    setDeletingContact(true);
    try {
      await deleteContact(deleteContactTarget._id);
      showToast('Contact deleted.', 'success');
      setDeleteContactTarget(null);
      loadDetail();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Unable to delete contact.'), 'error');
    } finally {
      setDeletingContact(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16">
        <Loader label="Loading company workspace..." />
      </div>
    );
  }

  if (error || !company) {
    return (
      <div>
        <div className="mb-4">
          <Link to="/companies" className="text-xs font-medium text-slate-500 hover:text-slate-900">
            ← Back to Companies
          </Link>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          <p className="font-semibold">Unable to open company</p>
          <p className="mt-1">{error || 'Company not found.'}</p>
        </div>
      </div>
    );
  }

  const intentScore = Number(company.intentScore) || 0;
  const intentLevel = company.intentLevel || 'Low';
  const breakdownEntries =
    company.scoreBreakdown && typeof company.scoreBreakdown === 'object'
      ? Object.entries(company.scoreBreakdown)
      : [];

  return (
    <div>
      <div className="mb-3">
        <Link to="/companies" className="text-xs font-medium text-slate-500 hover:text-slate-900">
          ← Back to Companies
        </Link>
      </div>

      {/* Account Header Card */}
      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {company.name}
              </h1>
              <Badge variant={COMPANY_STATUS_VARIANT[company.status] || 'neutral'}>
                {company.status}
              </Badge>
              {company.isArchived && <Badge variant="warning">Archived</Badge>}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>
                Domain: <strong className="text-slate-800">{company.domain}</strong>
              </span>
              <span>• {company.industry || 'Jewellery & Gems'}</span>
              <span>• {company.companySize} employees</span>
              {(company.city || company.state) && (
                <span>
                  • {[company.city, company.state].filter(Boolean).join(', ')}
                </span>
              )}
              <span>• Revenue: {formatInrCurrency(company.annualRevenue)}</span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span>
                Owner:{' '}
                <strong className="text-slate-700">
                  {company.assignedTo?.name || 'Unassigned'}
                </strong>
              </span>
              <span>Added {formatShortDate(company.createdAt)}</span>
              {company.website && (
                <a
                  href={company.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-amber-700 hover:underline"
                >
                  Visit Website ↗
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEditContacts && !company.isArchived && (
              <Button
                variant="accent"
                size="sm"
                onClick={() => {
                  setEditingContact(null);
                  setContactModalOpen(true);
                }}
              >
                + Add Contact
              </Button>
            )}
            {canEditCompany && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setEditCompanyOpen(true)}
                >
                  Edit Company
                </Button>
                <Button
                  variant={company.isArchived ? 'primary' : 'ghost'}
                  size="sm"
                  className={!company.isArchived ? 'text-rose-600 hover:bg-rose-50' : ''}
                  onClick={() => setArchiveConfirmOpen(true)}
                >
                  {company.isArchived ? 'Restore' : 'Archive'}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Intent Score & Breakdown */}
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Buying Intent Score</h2>
            <Badge variant={INTENT_BADGE_VARIANT[intentLevel] || 'neutral'}>
              {intentLevel} Intent
            </Badge>
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {intentScore} <span className="text-base font-normal text-slate-400">/ 100</span>
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${
                intentLevel === 'High'
                  ? 'bg-rose-500'
                  : intentLevel === 'Medium'
                    ? 'bg-amber-500'
                    : 'bg-sky-500'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, intentScore))}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Automated website tracking & recency scoring engine connects in Stage 6.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">Score Breakdown</h2>
          {breakdownEntries.length > 0 ? (
            <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
              {breakdownEntries.map(([key, val]) => (
                <li key={key} className="flex items-center justify-between border-b border-slate-100 pb-1">
                  <span className="capitalize">{key.replace(/_/g, ' ')}</span>
                  <span className="font-semibold text-slate-900">
                    {typeof val === 'object' ? JSON.stringify(val) : `+${val} pts`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-500">
              No tracked activity events yet. Itemized points (pricing views, demo requests,
              brochure downloads) will appear here once Stage 6 tracking is active.
            </p>
          )}
        </div>
      </div>

      {/* Tabbed Detail Workspace */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap gap-1 border-b border-slate-200 px-4 pt-3">
          {TABS.map((tab) => {
            const label = tab === 'Contacts' ? `Contacts (${contacts.length})` : tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                  activeTab === tab
                    ? 'border-amber-500 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {activeTab === 'Contacts' ? (
          <div className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Decision-Maker Contacts</h3>
                <p className="text-xs text-slate-500">
                  Stakeholders linked to {company.name}.
                </p>
              </div>
              {canEditContacts && !company.isArchived && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setEditingContact(null);
                    setContactModalOpen(true);
                  }}
                >
                  + Add Contact
                </Button>
              )}
            </div>

            {contacts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                No contacts recorded for {company.name} yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {contacts.map((contact) => (
                  <div
                    key={contact._id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {contact.firstName} {contact.lastName}
                        </p>
                        {contact.isPrimary && (
                          <Badge variant="success" size="sm">
                            Primary
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-600">
                        {contact.jobTitle || 'Role unspecified'}
                        {contact.department ? ` • ${contact.department}` : ''}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span>{contact.email}</span>
                        {contact.phone && <span>{contact.phone}</span>}
                        {contact.linkedInUrl && (
                          <a
                            href={contact.linkedInUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-700 hover:underline"
                          >
                            LinkedIn ↗
                          </a>
                        )}
                      </div>
                    </div>

                    {canEditContacts && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEditingContact(contact);
                            setContactModalOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-600 hover:bg-rose-50"
                          onClick={() => setDeleteContactTarget(contact)}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="p-6 text-sm text-slate-500">
            <strong>{activeTab}</strong> for <strong>{company.name}</strong> connects in{' '}
            {activeTab === 'Activity Timeline' ? 'Stage 6' : 'Stage 7'}.
          </div>
        )}
      </div>

      <CompanyFormModal
        isOpen={editCompanyOpen}
        onClose={() => setEditCompanyOpen(false)}
        initialCompany={company}
        assignees={assignees}
        onSaved={() => loadDetail()}
      />

      <ContactFormModal
        isOpen={contactModalOpen}
        onClose={() => {
          setContactModalOpen(false);
          setEditingContact(null);
        }}
        initialContact={editingContact}
        companies={[company]}
        lockedCompanyId={company._id}
        onSaved={() => loadDetail()}
      />

      <Modal
        isOpen={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        size="sm"
        title={company.isArchived ? 'Restore Company' : 'Archive Company'}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setArchiveConfirmOpen(false)}
              disabled={archiving}
            >
              Cancel
            </Button>
            <Button
              variant={company.isArchived ? 'primary' : 'danger'}
              loading={archiving}
              onClick={handleArchiveToggle}
            >
              {company.isArchived ? 'Restore Account' : 'Archive Account'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          {company.isArchived
            ? `Restore ${company.name} to active accounts?`
            : `Archive ${company.name}? Linked contacts and historical records remain intact.`}
        </p>
      </Modal>

      <Modal
        isOpen={Boolean(deleteContactTarget)}
        onClose={() => setDeleteContactTarget(null)}
        size="sm"
        title="Delete Contact"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteContactTarget(null)}
              disabled={deletingContact}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deletingContact}
              onClick={handleDeleteContact}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Delete{' '}
          <strong>
            {deleteContactTarget?.firstName} {deleteContactTarget?.lastName}
          </strong>
          ?
        </p>
      </Modal>
    </div>
  );
}
