import { useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../api/auth.api';
import { createContact, updateContact } from '../../api/contacts.api';
import { Button, Modal, useToast } from '../common';

const EMPTY_FORM = {
  companyId: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  jobTitle: '',
  department: '',
  linkedInUrl: '',
  isPrimary: false,
};

/**
 * Shared Add/Edit Contact modal used on ContactsPage and CompanyDetailPage.
 */
export default function ContactFormModal({
  isOpen,
  onClose,
  initialContact = null,
  companies = [],
  lockedCompanyId = '',
  onSaved,
}) {
  const { showToast } = useToast();
  const isEditing = Boolean(initialContact?._id);

  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    if (initialContact) {
      setForm({
        companyId:
          initialContact.companyId?._id ||
          initialContact.companyId ||
          lockedCompanyId ||
          '',
        firstName: initialContact.firstName || '',
        lastName: initialContact.lastName || '',
        email: initialContact.email || '',
        phone: initialContact.phone || '',
        jobTitle: initialContact.jobTitle || '',
        department: initialContact.department || '',
        linkedInUrl: initialContact.linkedInUrl || '',
        isPrimary: Boolean(initialContact.isPrimary),
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        companyId: lockedCompanyId || companies[0]?._id || '',
      });
    }
  }, [isOpen, initialContact, lockedCompanyId, companies]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (formError) setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.companyId) {
      setFormError('Please select a target company.');
      return;
    }
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setFormError('First name and last name are required.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) {
      setFormError('Please enter a valid work email address.');
      return;
    }
    if (form.linkedInUrl.trim() && !/^https?:\/\/.+/i.test(form.linkedInUrl.trim())) {
      setFormError('LinkedIn URL must start with http:// or https://.');
      return;
    }

    const payload = {
      companyId: form.companyId,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim().toLowerCase(),
      phone: form.phone.trim(),
      jobTitle: form.jobTitle.trim(),
      department: form.department.trim(),
      linkedInUrl: form.linkedInUrl.trim(),
      isPrimary: Boolean(form.isPrimary),
    };

    setSubmitting(true);
    setFormError('');
    try {
      const response = isEditing
        ? await updateContact(initialContact._id, payload)
        : await createContact(payload);
      const saved = response.data?.data;
      showToast(
        isEditing ? 'Contact updated successfully.' : 'Contact added successfully.',
        'success'
      );
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'Unable to save contact.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={isEditing ? 'Edit Decision-Maker Contact' : 'Add Decision-Maker Contact'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="contact-form" variant="primary" loading={submitting}>
            {isEditing ? 'Save Changes' : 'Create Contact'}
          </Button>
        </>
      }
    >
      <form id="contact-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {formError}
          </div>
        )}

        <div>
          <label htmlFor="contact-company" className="block text-xs font-medium text-slate-700">
            Company <span className="text-rose-500">*</span>
          </label>
          <select
            id="contact-company"
            name="companyId"
            value={form.companyId}
            onChange={handleChange}
            disabled={Boolean(lockedCompanyId)}
            required
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="">Select a company...</option>
            {companies.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name} ({c.domain})
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="contact-firstName" className="block text-xs font-medium text-slate-700">
              First Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="contact-firstName"
              name="firstName"
              type="text"
              required
              value={form.firstName}
              onChange={handleChange}
              placeholder="Rajesh"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="contact-lastName" className="block text-xs font-medium text-slate-700">
              Last Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="contact-lastName"
              name="lastName"
              type="text"
              required
              value={form.lastName}
              onChange={handleChange}
              placeholder="Zaveri"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="contact-email" className="block text-xs font-medium text-slate-700">
              Work Email <span className="text-rose-500">*</span>
            </label>
            <input
              id="contact-email"
              name="email"
              type="email"
              required
              value={form.email}
              onChange={handleChange}
              placeholder="rajesh@zaverijewels.in"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="contact-phone" className="block text-xs font-medium text-slate-700">
              Phone
            </label>
            <input
              id="contact-phone"
              name="phone"
              type="text"
              value={form.phone}
              onChange={handleChange}
              placeholder="+91 98200 12345"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="contact-jobTitle" className="block text-xs font-medium text-slate-700">
              Job Title
            </label>
            <input
              id="contact-jobTitle"
              name="jobTitle"
              type="text"
              value={form.jobTitle}
              onChange={handleChange}
              placeholder="Managing Director / Finance Head"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label htmlFor="contact-department" className="block text-xs font-medium text-slate-700">
              Department
            </label>
            <input
              id="contact-department"
              name="department"
              type="text"
              value={form.department}
              onChange={handleChange}
              placeholder="Executive / Finance / IT / Inventory"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>
        </div>

        <div>
          <label htmlFor="contact-linkedin" className="block text-xs font-medium text-slate-700">
            LinkedIn URL
          </label>
          <input
            id="contact-linkedin"
            name="linkedInUrl"
            type="url"
            value={form.linkedInUrl}
            onChange={handleChange}
            placeholder="https://www.linkedin.com/in/rajesh-zaveri"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            name="isPrimary"
            checked={form.isPrimary}
            onChange={handleChange}
            className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
          />
          <span>
            <span className="font-medium text-slate-900">Primary Decision-Maker</span>
            <span className="block text-xs text-slate-500">
              Setting this marks any previous primary contact for this company as secondary.
            </span>
          </span>
        </label>
      </form>
    </Modal>
  );
}
