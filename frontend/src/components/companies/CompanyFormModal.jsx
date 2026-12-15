import { useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../api/auth.api';
import { createCompany, updateCompany } from '../../api/companies.api';
import { COMPANY_SIZES, COMPANY_STATUSES } from '../../utils/formatters';
import { Button, Modal, useToast } from '../common';

const EMPTY_FORM = {
  name: '',
  domain: '',
  industry: 'Jewellery & Gems',
  companySize: '11-50',
  status: 'Prospect',
  city: '',
  state: '',
  website: '',
  annualRevenue: '',
  assignedTo: '',
};

const DOMAIN_REGEX = /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/**
 * Shared Add/Edit Target Company modal used on CompaniesPage and CompanyDetailPage.
 */
export default function CompanyFormModal({
  isOpen,
  onClose,
  initialCompany = null,
  assignees = [],
  onSaved,
}) {
  const { showToast } = useToast();
  const isEditing = Boolean(initialCompany?._id);

  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    if (initialCompany) {
      setForm({
        name: initialCompany.name || '',
        domain: initialCompany.domain || '',
        industry: initialCompany.industry || 'Jewellery & Gems',
        companySize: initialCompany.companySize || '11-50',
        status: initialCompany.status || 'Prospect',
        city: initialCompany.city || '',
        state: initialCompany.state || '',
        website: initialCompany.website || '',
        annualRevenue:
          initialCompany.annualRevenue !== undefined && initialCompany.annualRevenue !== null
            ? String(initialCompany.annualRevenue)
            : '',
        assignedTo:
          initialCompany.assignedTo?._id || initialCompany.assignedTo || '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [isOpen, initialCompany]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (formError) setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    const trimmedDomain = form.domain.trim().toLowerCase();

    if (!trimmedName) {
      setFormError('Company name is required.');
      return;
    }
    if (!DOMAIN_REGEX.test(trimmedDomain)) {
      setFormError('Please enter a valid domain hostname (e.g., zaverijewels.in).');
      return;
    }
    if (form.website.trim() && !/^https?:\/\/.+/i.test(form.website.trim())) {
      setFormError('Website URL must start with http:// or https://.');
      return;
    }
    if (form.annualRevenue !== '' && Number(form.annualRevenue) < 0) {
      setFormError('Annual revenue must be a non-negative number.');
      return;
    }

    const payload = {
      name: trimmedName,
      domain: trimmedDomain,
      industry: form.industry.trim() || 'Jewellery & Gems',
      companySize: form.companySize,
      status: form.status,
      city: form.city.trim(),
      state: form.state.trim(),
      website: form.website.trim(),
      annualRevenue: form.annualRevenue === '' ? 0 : Number(form.annualRevenue),
      assignedTo: form.assignedTo || null,
    };

    setSubmitting(true);
    setFormError('');
    try {
      const response = isEditing
        ? await updateCompany(initialCompany._id, payload)
        : await createCompany(payload);
      const savedCompany = response.data?.data;
      showToast(
        isEditing ? 'Company updated successfully.' : 'Company added successfully.',
        'success'
      );
      onSaved?.(savedCompany);
      onClose?.();
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'Unable to save company.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={isEditing ? 'Edit Target Company' : 'Add Target Company'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="company-form" variant="primary" loading={submitting}>
            {isEditing ? 'Save Changes' : 'Create Company'}
          </Button>
        </>
      }
    >
      <form id="company-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {formError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="company-name" className="block text-xs font-medium text-slate-700">
              Company Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="company-name"
              name="name"
              type="text"
              required
              value={form.name}
              onChange={handleChange}
              placeholder="Zaveri Jewels Pvt Ltd"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="company-domain" className="block text-xs font-medium text-slate-700">
              Domain <span className="text-rose-500">*</span>
            </label>
            <input
              id="company-domain"
              name="domain"
              type="text"
              required
              value={form.domain}
              onChange={handleChange}
              placeholder="zaverijewels.in"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="company-industry" className="block text-xs font-medium text-slate-700">
              Industry Segment
            </label>
            <input
              id="company-industry"
              name="industry"
              type="text"
              value={form.industry}
              onChange={handleChange}
              placeholder="Retail Jewellery / Bullion / Manufacturing"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="company-size" className="block text-xs font-medium text-slate-700">
              Company Size
            </label>
            <select
              id="company-size"
              name="companySize"
              value={form.companySize}
              onChange={handleChange}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            >
              {COMPANY_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size} employees
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="company-status" className="block text-xs font-medium text-slate-700">
              Account Status
            </label>
            <select
              id="company-status"
              name="status"
              value={form.status}
              onChange={handleChange}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            >
              {COMPANY_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="company-owner" className="block text-xs font-medium text-slate-700">
              Assigned Owner
            </label>
            <select
              id="company-owner"
              name="assignedTo"
              value={form.assignedTo}
              onChange={handleChange}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            >
              <option value="">Unassigned</option>
              {assignees.map((u) => (
                <option key={u._id} value={u._id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="company-city" className="block text-xs font-medium text-slate-700">
              City
            </label>
            <input
              id="company-city"
              name="city"
              type="text"
              value={form.city}
              onChange={handleChange}
              placeholder="Mumbai"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="company-state" className="block text-xs font-medium text-slate-700">
              State
            </label>
            <input
              id="company-state"
              name="state"
              type="text"
              value={form.state}
              onChange={handleChange}
              placeholder="Maharashtra"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="company-website" className="block text-xs font-medium text-slate-700">
              Website URL
            </label>
            <input
              id="company-website"
              name="website"
              type="url"
              value={form.website}
              onChange={handleChange}
              placeholder="https://www.zaverijewels.in"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="company-revenue" className="block text-xs font-medium text-slate-700">
              Annual Revenue (INR)
            </label>
            <input
              id="company-revenue"
              name="annualRevenue"
              type="number"
              min="0"
              step="1000"
              value={form.annualRevenue}
              onChange={handleChange}
              placeholder="25000000"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
