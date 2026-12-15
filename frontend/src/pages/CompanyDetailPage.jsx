import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  getCompanyActivities,
  recalculateCompanyIntent,
} from '../api/activities.api';
import { extractApiErrorMessage } from '../api/auth.api';
import {
  archiveCompany,
  getCompanyAssignees,
  getCompanyById,
  updateCompany,
} from '../api/companies.api';
import { deleteContact, getContacts } from '../api/contacts.api';
import LogActivityModal from '../components/activities/LogActivityModal';
import { Badge, Button, Loader, Modal, useToast } from '../components/common';
import CompanyFormModal from '../components/companies/CompanyFormModal';
import ContactFormModal from '../components/contacts/ContactFormModal';
import { getStoredUser } from '../utils/authStorage';
import {
  COMPANY_STATUS_VARIANT,
  EVENT_TYPES,
  EVENT_TYPE_META,
  INTENT_BADGE_VARIANT,
  canLogActivities,
  canRecalculateIntent,
  canWriteCompanies,
  canWriteContacts,
  formatDateTime,
  formatInrCurrency,
  formatShortDate,
} from '../utils/formatters';

const TABS = ['Activity Timeline', 'Contacts', 'Leads', 'Tasks', 'Campaigns'];

function getDemoSiteOrigin() {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  return apiUrl.replace(/\/api\/?$/, '');
}

export default function CompanyDetailPage() {
  const { id } = useParams();
  const { showToast } = useToast();
  const currentUser = getStoredUser();
  const canEditCompany = canWriteCompanies(currentUser?.role);
  const canEditContacts = canWriteContacts(currentUser?.role);
  const canLog = canLogActivities(currentUser?.role);
  const canRecalc = canRecalculateIntent(currentUser?.role);

  const [activeTab, setActiveTab] = useState('Activity Timeline');
  const [company, setCompany] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activities, setActivities] = useState([]);
  const [activityTotal, setActivityTotal] = useState(0);
  const [activityPage, setActivityPage] = useState(1);
  const [activityTotalPages, setActivityTotalPages] = useState(1);
  const [activityTypeFilter, setActivityTypeFilter] = useState('');
  const [activitiesLoading, setActivitiesLoading] = useState(false);

  const [logActivityOpen, setLogActivityOpen] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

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

  const loadActivities = useCallback(async () => {
    setActivitiesLoading(true);
    try {
      const params = { page: activityPage, limit: 15 };
      if (activityTypeFilter) params.eventType = activityTypeFilter;
      const res = await getCompanyActivities(id, params);
      const data = res.data?.data || {};
      setActivities(data.activities || []);
      setActivityTotal(data.total ?? 0);
      setActivityTotalPages(Math.max(1, data.totalPages || 1));
    } catch {
      setActivities([]);
    } finally {
      setActivitiesLoading(false);
    }
  }, [id, activityPage, activityTypeFilter]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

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

  const handleRecalculateIntent = async () => {
    if (!company) return;
    setRecalculating(true);
    try {
      const res = await recalculateCompanyIntent(company._id);
      const result = res.data?.data;
      showToast(
        `Intent score recalculated: ${result?.intentScore ?? 0}/100 (${result?.intentLevel ?? 'Low'}).`,
        'success'
      );
      await Promise.all([loadDetail(), loadActivities()]);
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Unable to recalculate intent score.'), 'error');
    } finally {
      setRecalculating(false);
    }
  };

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
  const breakdown =
    company.scoreBreakdown && typeof company.scoreBreakdown === 'object'
      ? company.scoreBreakdown
      : {};
  const byEventTypeEntries =
    breakdown.byEventType && typeof breakdown.byEventType === 'object'
      ? Object.entries(breakdown.byEventType)
      : [];
  const legacyEntries =
    byEventTypeEntries.length === 0
      ? Object.entries(breakdown).filter(([, val]) => typeof val === 'number')
      : [];

  const demoSiteUrl = `${getDemoSiteOrigin()}/demo-site/?domain=${encodeURIComponent(
    company.domain || ''
  )}`;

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
              {!company.isArchived && (
                <a
                  href={demoSiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-sky-700 hover:underline"
                >
                  Simulate on Demo Site ↗
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canLog && !company.isArchived && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setLogActivityOpen(true)}
              >
                + Log Activity
              </Button>
            )}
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
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Buying Intent Score</h2>
            <div className="flex items-center gap-2">
              <Badge variant={INTENT_BADGE_VARIANT[intentLevel] || 'neutral'}>
                {intentLevel} Intent
              </Badge>
              {canRecalc && (
                <Button
                  size="sm"
                  variant="ghost"
                  loading={recalculating}
                  onClick={handleRecalculateIntent}
                >
                  Recalculate
                </Button>
              )}
            </div>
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
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {breakdown.recencyDecayApplied ? '90-day recency decay • ' : 'Standard brief weights (cap 100) • '}
              <strong>{breakdown.totalEvents ?? activityTotal}</strong> events (
              <strong>{breakdown.recentEvents7d ?? 0}</strong> in last 7d)
            </span>
            <span>
              {breakdown.lastActivityAt
                ? `Last activity: ${formatDateTime(breakdown.lastActivityAt)}`
                : 'No tracked events yet'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Score Breakdown</h2>
            {typeof breakdown.rawScore === 'number' && breakdown.rawScore > 100 && (
              <span className="text-xs text-slate-500">
                Raw {breakdown.rawScore} pts (capped at 100)
              </span>
            )}
          </div>
          {byEventTypeEntries.length > 0 ? (
            <ul className="mt-3 space-y-2 text-xs text-slate-700">
              {byEventTypeEntries.map(([key, info]) => {
                const meta = EVENT_TYPE_META[key] || { label: key.replace(/_/g, ' '), badge: 'neutral' };
                return (
                  <li
                    key={key}
                    className="flex items-center justify-between border-b border-slate-100 pb-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <Badge variant={meta.badge} size="sm">
                        {meta.label}
                      </Badge>
                      <span className="text-slate-500">×{info.count}</span>
                    </div>
                    <span className="font-semibold text-slate-900">
                      +{info.weightedPoints} pts
                      {info.basePoints !== info.weightedPoints && (
                        <span className="ml-1 font-normal text-slate-400">
                          (base {info.basePoints})
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : legacyEntries.length > 0 ? (
            <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
              {legacyEntries.map(([key, val]) => (
                <li
                  key={key}
                  className="flex items-center justify-between border-b border-slate-100 pb-1"
                >
                  <span className="capitalize">{key.replace(/_/g, ' ')}</span>
                  <span className="font-semibold text-slate-900">+{val} pts</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-500">
              No tracked activity events yet. Log an activity above or visit the Demo Site to see
              itemized points (pricing views, demo requests, brochure downloads) here.
            </p>
          )}
        </div>
      </div>

      {/* Tabbed Detail Workspace */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap gap-1 border-b border-slate-200 px-4 pt-3">
          {TABS.map((tab) => {
            let label = tab;
            if (tab === 'Contacts') label = `Contacts (${contacts.length})`;
            if (tab === 'Activity Timeline') label = `Activity Timeline (${activityTotal})`;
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

        {activeTab === 'Activity Timeline' ? (
          <div className="p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Website &amp; Sales Activity Timeline</h3>
                <p className="text-xs text-slate-500">
                  Deduplicated events tracked via <code>eventId</code> for {company.name}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter activities by event type"
                  value={activityTypeFilter}
                  onChange={(e) => {
                    setActivityTypeFilter(e.target.value);
                    setActivityPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-amber-500 focus:outline-none"
                >
                  <option value="">All Event Types</option>
                  {EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {EVENT_TYPE_META[t]?.label || t}
                    </option>
                  ))}
                </select>
                {canLog && !company.isArchived && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => setLogActivityOpen(true)}
                  >
                    + Log Activity
                  </Button>
                )}
              </div>
            </div>

            {activitiesLoading ? (
              <div className="py-10">
                <Loader label="Loading activity timeline..." />
              </div>
            ) : activities.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                No tracked activities for {company.name} yet. Click{' '}
                <strong>+ Log Activity</strong> or open the{' '}
                <a
                  href={demoSiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-amber-700 hover:underline"
                >
                  Demo Site
                </a>{' '}
                to simulate visitor intent.
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {activities.map((act) => {
                    const meta = EVENT_TYPE_META[act.eventType] || {
                      label: act.eventType,
                      badge: 'neutral',
                    };
                    return (
                      <div
                        key={act._id}
                        className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={meta.badge} size="sm">
                              {meta.label}
                            </Badge>
                            <span className="text-xs font-semibold text-emerald-700">
                              +{act.points} pts
                            </span>
                            {act.pageUrl && (
                              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                                {act.pageUrl}
                              </code>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                            {act.contactId && (
                              <span>
                                Contact:{' '}
                                <strong className="text-slate-700">
                                  {act.contactId.firstName} {act.contactId.lastName}
                                </strong>{' '}
                                ({act.contactId.email})
                              </span>
                            )}
                            {act.sessionId && <span>Session: {act.sessionId}</span>}
                            {act.metadata?.note && (
                              <span className="text-slate-600">Note: {act.metadata.note}</span>
                            )}
                            {act.metadata?.source && (
                              <span>Source: {act.metadata.source}</span>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-right text-xs text-slate-500">
                          <p className="font-medium text-slate-700">
                            {formatDateTime(act.occurredAt)}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {act.eventId}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {activityTotalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
                    <span>
                      Page {activityPage} of {activityTotalPages} ({activityTotal} total)
                    </span>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={activityPage <= 1}
                        onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                      >
                        Prev
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={activityPage >= activityTotalPages}
                        onClick={() => setActivityPage((p) => p + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : activeTab === 'Contacts' ? (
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
            <strong>{activeTab}</strong> for <strong>{company.name}</strong> connects in Stage 7.
          </div>
        )}
      </div>

      <LogActivityModal
        isOpen={logActivityOpen}
        onClose={() => setLogActivityOpen(false)}
        company={company}
        contacts={contacts}
        onLogged={() => {
          setActivityPage(1);
          loadDetail();
          loadActivities();
        }}
      />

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
