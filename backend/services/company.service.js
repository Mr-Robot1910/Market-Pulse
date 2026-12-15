const { Company } = require('../models');
const AppError = require('../utils/AppError');
const { ROLES } = require('../utils/constants');
const { assertDatabaseReady, escapeRegex } = require('../utils/queryHelpers');

const ALLOWED_SORT_FIELDS = new Set(['intentScore', 'annualRevenue', 'createdAt']);

/**
 * Build MongoDB filter, sort, and pagination options from query parameters.
 * @param {object} query
 * @param {object|null} [currentUser]
 */
function buildCompanyQueryOptions(query = {}, currentUser = null) {
  const filter = {};

  if (currentUser && currentUser.role === ROLES.SALES_REP) {
    filter.assignedTo = currentUser._id;
  }

  if (query.isArchived === 'true' || query.isArchived === true) {
    filter.isArchived = true;
  } else if (query.includeArchived !== 'true' && query.includeArchived !== true) {
    filter.isArchived = false;
  }

  if (query.search && String(query.search).trim()) {
    const pattern = escapeRegex(String(query.search).trim());
    filter.name = { $regex: pattern, $options: 'i' };
  }

  if (query.domain && String(query.domain).trim()) {
    const pattern = escapeRegex(String(query.domain).trim().toLowerCase());
    filter.domain = { $regex: pattern, $options: 'i' };
  }

  if (query.industry && String(query.industry).trim()) {
    const pattern = escapeRegex(String(query.industry).trim());
    filter.industry = { $regex: `^${pattern}$`, $options: 'i' };
  }

  if (query.location && String(query.location).trim()) {
    const pattern = escapeRegex(String(query.location).trim());
    const locationRegex = { $regex: pattern, $options: 'i' };
    filter.$or = [{ city: locationRegex }, { state: locationRegex }];
  }

  if (query.companySize && String(query.companySize).trim()) {
    filter.companySize = String(query.companySize).trim();
  }

  if (query.status && String(query.status).trim()) {
    filter.status = String(query.status).trim();
  }

  if (query.intentLevel && String(query.intentLevel).trim()) {
    filter.intentLevel = String(query.intentLevel).trim();
  }

  let sortField = 'createdAt';
  let sortDirection = -1;

  if (query.sort && String(query.sort).trim()) {
    const rawSort = String(query.sort).trim();
    const isDesc = rawSort.startsWith('-');
    const candidate = isDesc ? rawSort.slice(1) : rawSort;
    if (ALLOWED_SORT_FIELDS.has(candidate)) {
      sortField = candidate;
      sortDirection = isDesc ? -1 : 1;
    }
  } else {
    if (query.sortBy && ALLOWED_SORT_FIELDS.has(String(query.sortBy).trim())) {
      sortField = String(query.sortBy).trim();
    }
    if (query.sortOrder && String(query.sortOrder).toLowerCase() === 'asc') {
      sortDirection = 1;
    }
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
 * List companies with search, filtering, sorting, and pagination.
 * @param {object} query
 * @param {object|null} [currentUser]
 * @returns {Promise<{companies: Array, total: number, page: number, limit: number, totalPages: number}>}
 */
async function listCompanies(query = {}, currentUser = null) {
  assertDatabaseReady();
  const { filter, sort, page, limit, skip } = buildCompanyQueryOptions(query, currentUser);

  const [companies, total] = await Promise.all([
    Company.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('assignedTo', 'name email role'),
    Company.countDocuments(filter),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    companies,
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Fetch a single company by ID.
 * SalesRep users may only view companies assigned to them.
 * @param {string} id
 * @param {object|null} [currentUser]
 */
async function getCompanyById(id, currentUser = null) {
  assertDatabaseReady();
  const company = await Company.findById(id)
    .populate('assignedTo', 'name email role')
    .populate('createdBy', 'name email role');

  if (!company) {
    throw new AppError('Company not found', 404);
  }

  if (currentUser && currentUser.role === ROLES.SALES_REP) {
    const assignedId = company.assignedTo?._id
      ? company.assignedTo._id.toString()
      : company.assignedTo
        ? company.assignedTo.toString()
        : null;

    if (!assignedId || assignedId !== currentUser._id.toString()) {
      throw new AppError('Forbidden: you can only view companies assigned to you.', 403);
    }
  }

  return company;
}

/**
 * Create a new target company record.
 * @param {object} payload
 * @param {string|null} [createdBy]
 */
async function createCompany(payload, createdBy = null) {
  assertDatabaseReady();

  const normalizedDomain = String(payload.domain || '')
    .trim()
    .toLowerCase();

  if (!normalizedDomain) {
    throw new AppError('Company domain is required', 400, [
      { field: 'domain', message: 'Company domain is required' },
    ]);
  }

  const existing = await Company.findOne({ domain: normalizedDomain }).select('_id domain');
  if (existing) {
    throw new AppError(`Company with domain '${normalizedDomain}' already exists`, 409, [
      { field: 'domain', message: 'domain already exists' },
    ]);
  }

  const company = await Company.create({
    name: payload.name,
    domain: normalizedDomain,
    industry: payload.industry,
    companySize: payload.companySize,
    status: payload.status,
    city: payload.city,
    state: payload.state,
    website: payload.website,
    annualRevenue: payload.annualRevenue,
    assignedTo: payload.assignedTo || null,
    createdBy: createdBy || payload.createdBy || null,
  });

  if (typeof company?.populate === 'function') {
    await company.populate('assignedTo', 'name email role');
  }

  return company;
}

/**
 * Update allowed company attributes.
 * @param {string} id
 * @param {object} payload
 */
async function updateCompany(id, payload) {
  assertDatabaseReady();
  const allowedFields = [
    'name',
    'domain',
    'industry',
    'companySize',
    'status',
    'city',
    'state',
    'website',
    'annualRevenue',
    'assignedTo',
    'isArchived',
  ];

  const updates = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field) && payload[field] !== undefined) {
      updates[field] =
        field === 'domain' ? String(payload[field]).trim().toLowerCase() : payload[field];
    }
  }

  if (updates.domain) {
    const duplicate = await Company.findOne({
      domain: updates.domain,
      _id: { $ne: id },
    }).select('_id domain');
    if (duplicate) {
      throw new AppError(`Company with domain '${updates.domain}' already exists`, 409, [
        { field: 'domain', message: 'domain already exists' },
      ]);
    }
  }

  const company = await Company.findByIdAndUpdate(id, updates, {
    new: true,
    runValidators: true,
  });

  if (!company) {
    throw new AppError('Company not found', 404);
  }

  if (typeof company?.populate === 'function') {
    await company.populate('assignedTo', 'name email role');
  }

  return company;
}

/**
 * Soft-archive a company by setting isArchived = true.
 * @param {string} id
 */
async function archiveCompany(id) {
  assertDatabaseReady();
  const company = await Company.findByIdAndUpdate(
    id,
    { isArchived: true },
    { new: true }
  );

  if (!company) {
    throw new AppError('Company not found', 404);
  }

  if (typeof company?.populate === 'function') {
    await company.populate('assignedTo', 'name email role');
  }

  return company;
}

module.exports = {
  buildCompanyQueryOptions,
  listCompanies,
  getCompanyById,
  createCompany,
  updateCompany,
  archiveCompany,
};
