const { Company, Contact } = require('../models');
const AppError = require('../utils/AppError');
const { ROLES } = require('../utils/constants');
const { assertDatabaseReady, escapeRegex } = require('../utils/queryHelpers');

const ALLOWED_SORT_FIELDS = new Set(['createdAt', 'firstName', 'lastName', 'isPrimary']);

/**
 * Resolve assigned company IDs for a SalesRep user.
 * @param {object} currentUser
 * @returns {Promise<Array>}
 */
async function getAssignedCompanyIds(currentUser) {
  const assignedCompanies = await Company.find({
    assignedTo: currentUser._id,
  }).select('_id');
  return assignedCompanies.map((c) => c._id);
}

/**
 * Assert that a SalesRep owns the referenced company.
 * @param {object} company
 * @param {object|null} currentUser
 * @param {string} actionLabel
 */
function assertSalesRepCompanyAccess(company, currentUser, actionLabel = 'access') {
  if (!currentUser || currentUser.role !== ROLES.SALES_REP) {
    return;
  }

  const assignedId = company?.assignedTo?._id
    ? company.assignedTo._id.toString()
    : company?.assignedTo
      ? company.assignedTo.toString()
      : null;

  if (!assignedId || assignedId !== currentUser._id.toString()) {
    throw new AppError(
      `Forbidden: you can only ${actionLabel} contacts for companies assigned to you.`,
      403
    );
  }
}

/**
 * Build MongoDB filter, sort, and pagination options for contacts.
 * @param {object} query
 */
function buildContactQueryOptions(query = {}) {
  const filter = {};

  if (query.companyId && String(query.companyId).trim()) {
    filter.companyId = String(query.companyId).trim();
  }

  if (query.isPrimary === 'true' || query.isPrimary === true) {
    filter.isPrimary = true;
  } else if (query.isPrimary === 'false' || query.isPrimary === false) {
    filter.isPrimary = false;
  }

  if (query.department && String(query.department).trim()) {
    const pattern = escapeRegex(String(query.department).trim());
    filter.department = { $regex: `^${pattern}$`, $options: 'i' };
  }

  if (query.search && String(query.search).trim()) {
    const pattern = escapeRegex(String(query.search).trim());
    const regex = { $regex: pattern, $options: 'i' };
    filter.$or = [
      { firstName: regex },
      { lastName: regex },
      { email: regex },
      { jobTitle: regex },
    ];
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
 * List contacts with search, companyId/isPrimary filtering, pagination, and SalesRep scoping.
 * @param {object} query
 * @param {object|null} [currentUser]
 */
async function listContacts(query = {}, currentUser = null) {
  assertDatabaseReady();
  const { filter, sort, page, limit, skip } = buildContactQueryOptions(query);

  if (currentUser && currentUser.role === ROLES.SALES_REP) {
    const assignedCompanyIds = await getAssignedCompanyIds(currentUser);
    const assignedSet = new Set(assignedCompanyIds.map((id) => id.toString()));

    if (filter.companyId) {
      if (!assignedSet.has(String(filter.companyId))) {
        return {
          contacts: [],
          total: 0,
          page,
          limit,
          totalPages: 0,
        };
      }
    } else {
      filter.companyId = { $in: assignedCompanyIds };
    }
  }

  const [contacts, total] = await Promise.all([
    Contact.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('companyId', 'name domain status intentLevel intentScore assignedTo')
      .populate('createdBy', 'name email role'),
    Contact.countDocuments(filter),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    contacts,
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Fetch a single contact by ID.
 * @param {string} id
 * @param {object|null} [currentUser]
 */
async function getContactById(id, currentUser = null) {
  assertDatabaseReady();
  const contact = await Contact.findById(id)
    .populate('companyId', 'name domain status intentLevel intentScore assignedTo')
    .populate('createdBy', 'name email role');

  if (!contact) {
    throw new AppError('Contact not found', 404);
  }

  assertSalesRepCompanyAccess(contact.companyId, currentUser, 'view');

  return contact;
}

/**
 * Create a new contact linked to an existing non-archived company.
 * @param {object} payload
 * @param {object|null} [currentUser]
 */
async function createContact(payload, currentUser = null) {
  assertDatabaseReady();

  const company = await Company.findById(payload.companyId).select(
    '_id name domain isArchived assignedTo'
  );
  if (!company) {
    throw new AppError('Company not found', 404);
  }
  if (company.isArchived) {
    throw new AppError('Cannot add a contact to an archived company', 400);
  }

  assertSalesRepCompanyAccess(company, currentUser, 'create');

  if (payload.isPrimary === true) {
    await Contact.updateMany(
      { companyId: company._id, isPrimary: true },
      { $set: { isPrimary: false } }
    );
  }

  const contact = await Contact.create({
    companyId: company._id,
    firstName: payload.firstName,
    lastName: payload.lastName,
    email: String(payload.email || '').trim().toLowerCase(),
    phone: payload.phone,
    jobTitle: payload.jobTitle,
    department: payload.department,
    isPrimary: Boolean(payload.isPrimary),
    linkedInUrl: payload.linkedInUrl,
    createdBy: currentUser?._id || payload.createdBy || null,
  });

  if (typeof contact?.populate === 'function') {
    await contact.populate('companyId', 'name domain status intentLevel intentScore assignedTo');
  }

  return contact;
}

/**
 * Update an existing contact.
 * @param {string} id
 * @param {object} payload
 * @param {object|null} [currentUser]
 */
async function updateContact(id, payload, currentUser = null) {
  assertDatabaseReady();

  const existing = await Contact.findById(id).populate('companyId', '_id assignedTo isArchived');
  if (!existing) {
    throw new AppError('Contact not found', 404);
  }

  assertSalesRepCompanyAccess(existing.companyId, currentUser, 'update');

  let targetCompanyId = existing.companyId?._id || existing.companyId;

  if (payload.companyId && String(payload.companyId) !== String(targetCompanyId)) {
    const nextCompany = await Company.findById(payload.companyId).select(
      '_id name domain isArchived assignedTo'
    );
    if (!nextCompany) {
      throw new AppError('Target company not found', 404);
    }
    if (nextCompany.isArchived) {
      throw new AppError('Cannot move a contact to an archived company', 400);
    }
    assertSalesRepCompanyAccess(nextCompany, currentUser, 'move');
    targetCompanyId = nextCompany._id;
  }

  const allowedFields = [
    'companyId',
    'firstName',
    'lastName',
    'email',
    'phone',
    'jobTitle',
    'department',
    'isPrimary',
    'linkedInUrl',
  ];

  const updates = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field) && payload[field] !== undefined) {
      updates[field] =
        field === 'email' ? String(payload[field]).trim().toLowerCase() : payload[field];
    }
  }

  if (updates.isPrimary === true) {
    await Contact.updateMany(
      { companyId: targetCompanyId, _id: { $ne: existing._id }, isPrimary: true },
      { $set: { isPrimary: false } }
    );
  }

  const updated = await Contact.findByIdAndUpdate(id, updates, {
    new: true,
    runValidators: true,
  });

  if (!updated) {
    throw new AppError('Contact not found', 404);
  }

  if (typeof updated?.populate === 'function') {
    await updated.populate('companyId', 'name domain status intentLevel intentScore assignedTo');
  }

  return updated;
}

/**
 * Permanently delete a contact.
 * @param {string} id
 * @param {object|null} [currentUser]
 */
async function deleteContact(id, currentUser = null) {
  assertDatabaseReady();

  const existing = await Contact.findById(id).populate('companyId', '_id assignedTo');
  if (!existing) {
    throw new AppError('Contact not found', 404);
  }

  assertSalesRepCompanyAccess(existing.companyId, currentUser, 'delete');

  const deleted = await Contact.findByIdAndDelete(id);
  if (!deleted) {
    throw new AppError('Contact not found', 404);
  }

  return deleted;
}

module.exports = {
  buildContactQueryOptions,
  listContacts,
  getContactById,
  createContact,
  updateContact,
  deleteContact,
};
