const { Company, Contact, Lead, Notification, User } = require('../models');
const AppError = require('../utils/AppError');
const { LEAD_STATUS_TRANSITIONS, ROLES } = require('../utils/constants');
const { assertDatabaseReady, escapeRegex } = require('../utils/queryHelpers');

const ALLOWED_SORT_FIELDS = new Set([
  'createdAt',
  'estimatedValue',
  'expectedCloseDate',
  'followUpDate',
  'status',
]);

/**
 * Enforce the Lead lifecycle state machine.
 * Throws 400 AppError on any invalid status transition.
 * @param {string} fromStatus
 * @param {string} toStatus
 */
function validateStatusTransition(fromStatus, toStatus) {
  const allowedNext = LEAD_STATUS_TRANSITIONS[fromStatus];
  if (!Array.isArray(allowedNext) || !allowedNext.includes(toStatus)) {
    throw new AppError(
      `Invalid lead status transition from '${fromStatus}' to '${toStatus}'.`,
      400
    );
  }
}

/**
 * Verify whether the user may assign/reassign leads.
 * Only Admin and SalesManager may assign leads.
 * @param {object|null} currentUser
 * @returns {boolean}
 */
function canAssignLeads(currentUser) {
  if (!currentUser) return true;
  return currentUser.role === ROLES.ADMIN || currentUser.role === ROLES.SALES_MANAGER;
}

/**
 * Assert that a SalesRep only accesses/modifies leads assigned to them.
 * @param {object} lead
 * @param {object|null} currentUser
 * @param {string} actionLabel
 */
function assertSalesRepLeadAccess(lead, currentUser, actionLabel = 'access') {
  if (!currentUser || currentUser.role !== ROLES.SALES_REP) {
    return;
  }

  const assignedId = lead?.assignedTo?._id
    ? lead.assignedTo._id.toString()
    : lead?.assignedTo
      ? lead.assignedTo.toString()
      : null;

  if (!assignedId || assignedId !== currentUser._id.toString()) {
    throw new AppError(
      `Forbidden: you can only ${actionLabel} leads assigned to you.`,
      403
    );
  }
}

/**
 * Validate that the referenced company exists and is not archived, and if contactId
 * is provided, that the contact exists and belongs to the same company.
 * @param {string} companyId
 * @param {string|null|undefined} contactId
 */
async function assertCompanyAndContactValid(companyId, contactId) {
  const company = await Company.findById(companyId).select('_id name isArchived assignedTo');
  if (!company) {
    throw new AppError('Company not found', 404);
  }
  if (company.isArchived) {
    throw new AppError('Cannot link a lead to an archived company', 400);
  }

  let contact = null;
  if (contactId) {
    contact = await Contact.findById(contactId).select('_id companyId firstName lastName');
    if (!contact) {
      throw new AppError('Contact not found', 404);
    }
    if (String(contact.companyId) !== String(company._id)) {
      throw new AppError('Contact does not belong to the specified company', 400, [
        { field: 'contactId', message: 'Contact must belong to the lead company' },
      ]);
    }
  }

  return { company, contact };
}

/**
 * Validate that an assigned user exists and is active.
 * @param {string} userId
 */
async function assertAssigneeValid(userId) {
  const user = await User.findById(userId).select('_id name email role isActive');
  if (!user) {
    throw new AppError('Assigned user not found', 404);
  }
  if (user.isActive === false) {
    throw new AppError('Cannot assign a lead to an inactive user', 400);
  }
  return user;
}

/**
 * Persist a Notification document when a recipient userId is available.
 * @param {{ userId: any, type: string, message: string, leadId: any }} params
 */
async function createLeadNotification({ userId, type, message, leadId }) {
  if (!userId) return null;
  return Notification.create({
    userId,
    type,
    message,
    relatedEntityType: 'Lead',
    relatedEntityId: leadId,
  });
}

async function populateLeadDoc(doc) {
  if (!doc || typeof doc.populate !== 'function') {
    return doc;
  }
  await doc.populate([
    { path: 'companyId', select: 'name domain status intentLevel intentScore' },
    { path: 'contactId', select: 'firstName lastName email jobTitle isPrimary' },
    { path: 'assignedTo', select: 'name email role' },
    { path: 'createdBy', select: 'name email role' },
    { path: 'notes.createdBy', select: 'name email role' },
  ]);
  return doc;
}

/**
 * Build MongoDB filter, sort, and pagination options for leads.
 * @param {object} query
 * @param {object|null} [currentUser]
 */
function buildLeadQueryOptions(query = {}, currentUser = null) {
  const filter = {};

  if (currentUser && currentUser.role === ROLES.SALES_REP) {
    filter.assignedTo = currentUser._id;
  } else if (query.assignedTo && String(query.assignedTo).trim()) {
    filter.assignedTo = String(query.assignedTo).trim();
  }

  if (query.companyId && String(query.companyId).trim()) {
    filter.companyId = String(query.companyId).trim();
  }

  if (query.status && String(query.status).trim()) {
    filter.status = String(query.status).trim();
  }

  if (query.search && String(query.search).trim()) {
    const pattern = escapeRegex(String(query.search).trim());
    const regex = { $regex: pattern, $options: 'i' };
    filter.$or = [{ title: regex }, { source: regex }];
  }

  let sortField = 'createdAt';
  let sortDirection = -1;

  if (query.sortBy && ALLOWED_SORT_FIELDS.has(String(query.sortBy).trim())) {
    sortField = String(query.sortBy).trim();
  }
  if (query.sortOrder && String(query.sortOrder).toLowerCase() === 'asc') {
    sortDirection = 1;
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 10));
  const skip = (page - 1) * limit;

  return {
    filter,
    sort: { [sortField]: sortDirection, _id: -1 },
    page,
    limit,
    skip,
  };
}

/**
 * List leads with search, status, assignedTo, companyId filters, and pagination.
 * SalesRep sees only leads assigned to them.
 * @param {object} query
 * @param {object|null} [currentUser]
 */
async function listLeads(query = {}, currentUser = null) {
  assertDatabaseReady();
  const { filter, sort, page, limit, skip } = buildLeadQueryOptions(query, currentUser);

  const [leads, total] = await Promise.all([
    Lead.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('companyId', 'name domain status intentLevel intentScore')
      .populate('contactId', 'firstName lastName email jobTitle isPrimary')
      .populate('assignedTo', 'name email role')
      .populate('createdBy', 'name email role'),
    Lead.countDocuments(filter),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    leads,
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Fetch a single lead by ID.
 * SalesRep can only view leads assigned to them.
 * @param {string} id
 * @param {object|null} [currentUser]
 */
async function getLeadById(id, currentUser = null) {
  assertDatabaseReady();
  const lead = await Lead.findById(id)
    .populate('companyId', 'name domain status intentLevel intentScore')
    .populate('contactId', 'firstName lastName email jobTitle isPrimary')
    .populate('assignedTo', 'name email role')
    .populate('createdBy', 'name email role')
    .populate('notes.createdBy', 'name email role');

  if (!lead) {
    throw new AppError('Lead not found', 404);
  }

  assertSalesRepLeadAccess(lead, currentUser, 'view');

  return lead;
}

/**
 * Create a new lead in initial 'New' status and emit assignment Notification if assigned.
 * @param {object} payload
 * @param {object|null} [currentUser]
 */
async function createLead(payload, currentUser = null) {
  assertDatabaseReady();

  if (payload.status && payload.status !== 'New') {
    throw new AppError("New leads must start in status 'New'", 400);
  }

  const { company } = await assertCompanyAndContactValid(
    payload.companyId,
    payload.contactId || null
  );

  let assignedTo = payload.assignedTo || null;
  if (assignedTo) {
    if (currentUser && !canAssignLeads(currentUser)) {
      if (String(assignedTo) !== String(currentUser._id)) {
        throw new AppError(
          'Forbidden: only Admin or SalesManager can assign leads.',
          403
        );
      }
    }
    await assertAssigneeValid(assignedTo);
  } else if (currentUser && currentUser.role === ROLES.SALES_REP) {
    assignedTo = currentUser._id;
  }

  const title =
    payload.title && String(payload.title).trim()
      ? String(payload.title).trim()
      : `${company.name} ERP Opportunity`;

  const lead = await Lead.create({
    companyId: company._id,
    contactId: payload.contactId || null,
    title,
    status: 'New',
    source: payload.source || 'Website Intent',
    estimatedValue: payload.estimatedValue ?? 0,
    expectedCloseDate: payload.expectedCloseDate || null,
    followUpDate: payload.followUpDate || null,
    assignedTo,
    createdBy: currentUser?._id || payload.createdBy || null,
  });

  if (assignedTo) {
    await createLeadNotification({
      userId: assignedTo,
      type: 'lead_assigned',
      message: `Lead "${lead.title}" has been assigned to you.`,
      leadId: lead._id,
    });
  }

  return populateLeadDoc(lead);
}

/**
 * Update lead fields, enforcing transition rules, contact-company integrity,
 * assignment RBAC, and notifications.
 * @param {string} id
 * @param {object} payload
 * @param {object|null} [currentUser]
 */
async function updateLead(id, payload, currentUser = null) {
  assertDatabaseReady();

  const existing = await Lead.findById(id);
  if (!existing) {
    throw new AppError('Lead not found', 404);
  }

  assertSalesRepLeadAccess(existing, currentUser, 'update');

  const prevAssigned = existing.assignedTo ? String(existing.assignedTo) : null;
  const hasAssignedProp = Object.prototype.hasOwnProperty.call(payload, 'assignedTo');
  const nextAssigned = hasAssignedProp
    ? payload.assignedTo
      ? String(payload.assignedTo)
      : null
    : prevAssigned;

  const assignmentChanged = hasAssignedProp && nextAssigned !== prevAssigned;
  if (assignmentChanged) {
    if (currentUser && !canAssignLeads(currentUser)) {
      throw new AppError(
        'Forbidden: only Admin or SalesManager can assign or reassign leads.',
        403
      );
    }
    if (nextAssigned) {
      await assertAssigneeValid(nextAssigned);
    }
  }

  const hasCompanyProp = Object.prototype.hasOwnProperty.call(payload, 'companyId');
  const hasContactProp = Object.prototype.hasOwnProperty.call(payload, 'contactId');
  if (hasCompanyProp || hasContactProp) {
    const targetCompanyId = hasCompanyProp ? payload.companyId : existing.companyId;
    const targetContactId = hasContactProp ? payload.contactId || null : existing.contactId;
    await assertCompanyAndContactValid(targetCompanyId, targetContactId);
  }

  const prevStatus = existing.status;
  const statusChanged =
    Object.prototype.hasOwnProperty.call(payload, 'status') &&
    payload.status !== undefined &&
    payload.status !== prevStatus;

  if (statusChanged) {
    validateStatusTransition(prevStatus, payload.status);
  }

  const allowedFields = [
    'companyId',
    'contactId',
    'title',
    'status',
    'source',
    'estimatedValue',
    'expectedCloseDate',
    'followUpDate',
    'assignedTo',
  ];

  const updates = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field) && payload[field] !== undefined) {
      updates[field] = payload[field];
    }
  }

  const updated = await Lead.findByIdAndUpdate(id, updates, {
    new: true,
    runValidators: true,
  });

  if (!updated) {
    throw new AppError('Lead not found', 404);
  }

  if (assignmentChanged && nextAssigned) {
    await createLeadNotification({
      userId: nextAssigned,
      type: 'lead_assigned',
      message: `Lead "${updated.title}" has been assigned to you.`,
      leadId: updated._id,
    });
  }

  if (statusChanged) {
    const recipient =
      updated.assignedTo || updated.createdBy || currentUser?._id || null;
    await createLeadNotification({
      userId: recipient,
      type: 'system',
      message: `Lead "${updated.title}" status changed from ${prevStatus} to ${updated.status}.`,
      leadId: updated._id,
    });
  }

  return populateLeadDoc(updated);
}

/**
 * Transition a lead's status via PATCH /api/leads/:id/status.
 * @param {string} id
 * @param {string} nextStatus
 * @param {object|null} [currentUser]
 */
async function transitionLeadStatus(id, nextStatus, currentUser = null) {
  assertDatabaseReady();

  const existing = await Lead.findById(id);
  if (!existing) {
    throw new AppError('Lead not found', 404);
  }

  assertSalesRepLeadAccess(existing, currentUser, 'update');
  validateStatusTransition(existing.status, nextStatus);

  const prevStatus = existing.status;
  const updated = await Lead.findByIdAndUpdate(
    id,
    { status: nextStatus },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw new AppError('Lead not found', 404);
  }

  const recipient = updated.assignedTo || updated.createdBy || currentUser?._id || null;
  await createLeadNotification({
    userId: recipient,
    type: 'system',
    message: `Lead "${updated.title}" status changed from ${prevStatus} to ${updated.status}.`,
    leadId: updated._id,
  });

  return populateLeadDoc(updated);
}

/**
 * Append a timestamped collaboration note to a lead.
 * @param {string} id
 * @param {string} text
 * @param {object} currentUser
 */
async function addLeadNote(id, text, currentUser) {
  assertDatabaseReady();

  const existing = await Lead.findById(id);
  if (!existing) {
    throw new AppError('Lead not found', 404);
  }

  assertSalesRepLeadAccess(existing, currentUser, 'update');

  const trimmed = String(text || '').trim();
  if (!trimmed) {
    throw new AppError('Note text is required', 400, [
      { field: 'text', message: 'Note text is required' },
    ]);
  }

  const noteEntry = {
    text: trimmed,
    createdBy: currentUser._id,
    createdAt: new Date(),
  };

  const updated = await Lead.findByIdAndUpdate(
    id,
    { $push: { notes: noteEntry } },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw new AppError('Lead not found', 404);
  }

  return populateLeadDoc(updated);
}

/**
 * Permanently delete a lead (Admin only).
 * @param {string} id
 */
async function deleteLead(id) {
  assertDatabaseReady();
  const deleted = await Lead.findByIdAndDelete(id);
  if (!deleted) {
    throw new AppError('Lead not found', 404);
  }
  return deleted;
}

module.exports = {
  validateStatusTransition,
  buildLeadQueryOptions,
  listLeads,
  getLeadById,
  createLead,
  updateLead,
  transitionLeadStatus,
  addLeadNote,
  deleteLead,
};
