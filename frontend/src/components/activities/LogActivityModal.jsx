import { useEffect, useState } from 'react';
import { logCompanyActivity } from '../../api/activities.api';
import { extractApiErrorMessage } from '../../api/auth.api';
import { EVENT_TYPES, EVENT_TYPE_META } from '../../utils/formatters';
import { Button, Modal, useToast } from '../common';

function createUniqueId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Modal for logging or simulating a website/sales activity event on a company.
 */
export default function LogActivityModal({
  isOpen,
  onClose,
  company,
  contacts = [],
  onLogged,
}) {
  const { showToast } = useToast();
  const [eventType, setEventType] = useState('PRICING_VISIT');
  const [contactId, setContactId] = useState('');
  const [pageUrl, setPageUrl] = useState(EVENT_TYPE_META.PRICING_VISIT.defaultUrl);
  const [sessionId, setSessionId] = useState('');
  const [note, setNote] = useState('');
  const [eventId, setEventId] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setEventType('PRICING_VISIT');
    setContactId('');
    setPageUrl(EVENT_TYPE_META.PRICING_VISIT.defaultUrl);
    setSessionId(createUniqueId('sess'));
    setNote('');
    setEventId(createUniqueId('evt'));
    setFormError('');
  }, [isOpen]);

  const handleEventTypeChange = (e) => {
    const nextType = e.target.value;
    setEventType(nextType);
    setPageUrl(EVENT_TYPE_META[nextType]?.defaultUrl || '/');
    if (formError) setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!company?._id) return;

    setSubmitting(true);
    setFormError('');
    try {
      const res = await logCompanyActivity({
        eventId,
        companyId: company._id,
        contactId: contactId || undefined,
        eventType,
        pageUrl: pageUrl.trim() || '/',
        sessionId: sessionId.trim() || createUniqueId('sess'),
        occurredAt: new Date().toISOString(),
        metadata: {
          source: 'marketpulse_simulator',
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });

      const data = res.data?.data;
      const intent = data?.companyIntent;
      showToast(
        intent?.spikeTriggered
          ? `Logged ${EVENT_TYPE_META[eventType]?.label || eventType}. ${company.name} surged to ${intent.intentLevel} Intent (${intent.intentScore}/100)!`
          : `Activity logged (+${data?.activity?.points ?? 0} pts). Score: ${intent?.intentScore ?? 0}/100.`,
        intent?.spikeTriggered ? 'info' : 'success'
      );
      onLogged?.(data);
      onClose?.();
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'Unable to log activity.'));
    } finally {
      setSubmitting(false);
    }
  };

  const selectedMeta = EVENT_TYPE_META[eventType] || { label: eventType, points: 5 };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Log / Simulate Activity — ${company?.name || ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="log-activity-form" variant="primary" loading={submitting}>
            Record Event (+{selectedMeta.points} pts)
          </Button>
        </>
      }
    >
      <form id="log-activity-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {formError}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Activity Event Type
          </label>
          <select
            value={eventType}
            onChange={handleEventTypeChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-amber-500 focus:outline-none"
          >
            {EVENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {EVENT_TYPE_META[type]?.label || type} (+{EVENT_TYPE_META[type]?.points ?? 5} pts)
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Decision-Maker Contact (Optional)
          </label>
          <select
            value={contactId}
            onChange={(e) => setContactId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-amber-500 focus:outline-none"
          >
            <option value="">Anonymous / Account-level visitor</option>
            {contacts.map((ct) => (
              <option key={ct._id} value={ct._id}>
                {ct.firstName} {ct.lastName} ({ct.email})
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Page URL</label>
            <input
              type="text"
              value={pageUrl}
              onChange={(e) => setPageUrl(e.target.value)}
              placeholder="/pricing"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-amber-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Session ID</label>
            <input
              type="text"
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Context / Referrer Note (Optional)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Viewed multi-branch GST compliance pricing"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <p className="text-[11px] text-slate-400">
          Idempotency key: <code>{eventId}</code>
        </p>
      </form>
    </Modal>
  );
}
