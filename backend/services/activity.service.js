const { Activity, Company, Contact } = require('../models');
const AppError = require('../utils/AppError');
const { ROLES } = require('../utils/constants');
const { assertDatabaseReady, escapeRegex } = require('../utils/queryHelpers');
const { getEventPoints, recalculateCompanyIntent } = require('./intentScoring.service');

/**
 * Normalize a domain string, URL, or work email into a lowercase canonical hostname.
 * @param {string|null|undefined} raw
 * @returns {string}
 */
function normalizeDomainInput(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let value = raw.trim().toLowerCase();
  if (!value) return '';

  if (value.includes('@')) {
    const parts = value.split('@');
    value = parts[parts.length - 1].trim();
  }

  value = value.replace(/^https?:\/\//, '');
  value = value.split('/')[0].split('?')[0].split('#')[0];
  value = value.split(':')[0];
  value = value.replace(/^www\./, '');
  return value.trim();
}

/**
 * Assert that a SalesRep only reads/logs activities for companies assigned to them.
 * @param {object} company
 * @param {object|null} currentUser
 * @param {string} actionLabel
 */
function assertSalesRepCompanyAccess(company, currentUser, actionLabel = 'view') {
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
      `Forbidden: you can only ${actionLabel} activities for companies assigned to you.`,
      403
    );
  }
}

/**
 * Resolve target Company (by companyId, domain, or visitor email domain) and optional Contact.
 * @param {object} payload
 */
async function resolveCompanyAndContact(payload = {}) {
  let company = null;

  if (payload.companyId) {
    company = await Company.findById(payload.companyId).select(
      '_id name domain isArchived assignedTo intentScore intentLevel'
    );
    if (!company) {
      throw new AppError('Company not found', 404);
    }
  } else {
    const normalizedDomain =
      normalizeDomainInput(payload.domain) || normalizeDomainInput(payload.email);

    if (!normalizedDomain) {
      throw new AppError(
        'Either companyId, domain, or visitor email is required to attribute activity',
        400
      );
    }

    company = await Company.findOne({ domain: normalizedDomain }).select(
      '_id name domain isArchived assignedTo intentScore intentLevel'
    );
    if (!company) {
      throw new AppError(`No target company registered for domain '${normalizedDomain}'`, 404);
    }
  }

  if (company.isArchived) {
    throw new AppError('Cannot record activity for an archived company', 400);
  }

  let resolvedContactId = null;
  if (payload.contactId) {
    const contact = await Contact.findById(payload.contactId).select('_id companyId');
    if (!contact) {
      throw new AppError('Contact not found', 404);
    }
    if (String(contact.companyId) !== String(company._id)) {
      throw new AppError('Contact does not belong to the specified company', 400, [
        { field: 'contactId', message: 'Contact must belong to the target company' },
      ]);
    }
    resolvedContactId = contact._id;
  } else if (payload.email && typeof payload.email === 'string') {
    const emailLower = payload.email.trim().toLowerCase();
    if (emailLower) {
      const matchedContact = await Contact.findOne({
        companyId: company._id,
        email: emailLower,
      }).select('_id');
      if (matchedContact) {
        resolvedContactId = matchedContact._id;
      }
    }
  }

  return { company, resolvedContactId };
}

/**
 * Record a deduplicated website/sales activity event and recalculate the company's
 * buying-intent score, tier, scoreBreakdown, and intent_spike notifications.
 * Repeated eventIds return { duplicate: true, ignored: true, eventId } without
 * reprocessing or rescoring.
 * @param {object} payload
 * @param {object|null} [currentUser]
 */
async function trackActivity(payload, currentUser = null) {
  assertDatabaseReady();

  const eventId = typeof payload.eventId === 'string' ? payload.eventId.trim() : '';
  if (!eventId) {
    throw new AppError('eventId is required for idempotent activity tracking', 400, [
      { field: 'eventId', message: 'eventId is required' },
    ]);
  }

  const duplicate = await Activity.findOne({ eventId }).select('_id eventId');
  if (duplicate) {
    return {
      duplicate: true,
      ignored: true,
      eventId,
    };
  }

  const { company, resolvedContactId } = await resolveCompanyAndContact(payload);
  assertSalesRepCompanyAccess(company, currentUser, 'log');

  const points = getEventPoints(payload.eventType);
  const occurredAt = payload.occurredAt ? new Date(payload.occurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    throw new AppError('occurredAt must be a valid ISO date', 400);
  }

  const metadata =
    payload.metadata && typeof payload.metadata === 'object' && !Array.isArray(payload.metadata)
      ? { ...payload.metadata }
      : {};
  if (payload.email && !metadata.visitorEmail) {
    metadata.visitorEmail = String(payload.email).trim().toLowerCase();
  }
  if (currentUser?._id && !metadata.loggedBy) {
    metadata.loggedBy = currentUser.name || currentUser.email || String(currentUser._id);
  }

  let activity;
  try {
    activity = await Activity.create({
      eventId,
      companyId: company._id,
      contactId: resolvedContactId,
      eventType: payload.eventType,
      pageUrl: typeof payload.pageUrl === 'string' ? payload.pageUrl.trim() : '',
      sessionId: typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '',
      metadata,
      points,
      occurredAt,
    });
  } catch (err) {
    // Handle concurrent duplicate writes hitting MongoDB unique index on eventId
    if (err?.code === 11000 && err?.keyPattern?.eventId) {
      return {
        duplicate: true,
        ignored: true,
        eventId,
      };
    }
    throw err;
  }

  if (typeof activity.populate === 'function') {
    await activity.populate([
      { path: 'companyId', select: 'name domain intentScore intentLevel' },
      { path: 'contactId', select: 'firstName lastName email jobTitle' },
    ]);
  }

  const intentResult = await recalculateCompanyIntent(company._id);

  return {
    duplicate: false,
    activity,
    companyIntent: {
      companyId: company._id,
      name: company.name,
      domain: company.domain,
      intentScore: intentResult.intentScore,
      intentLevel: intentResult.intentLevel,
      scoreBreakdown: intentResult.scoreBreakdown,
      previousScore: intentResult.previousScore,
      previousLevel: intentResult.previousLevel,
      spikeTriggered: intentResult.spikeTriggered,
    },
  };
}

/**
 * Build MongoDB query filter and pagination options for activities.
 * @param {object} query
 */
function buildActivityQueryOptions(query = {}) {
  const filter = {};

  if (query.companyId && String(query.companyId).trim()) {
    filter.companyId = String(query.companyId).trim();
  }

  if (query.eventType && String(query.eventType).trim()) {
    filter.eventType = String(query.eventType).trim();
  }

  if (query.sessionId && String(query.sessionId).trim()) {
    filter.sessionId = String(query.sessionId).trim();
  }

  if (query.startDate || query.endDate) {
    filter.occurredAt = {};
    if (query.startDate) {
      filter.occurredAt.$gte = new Date(query.startDate);
    }
    if (query.endDate) {
      filter.occurredAt.$lte = new Date(query.endDate);
    }
  }

  if (query.search && String(query.search).trim()) {
    const pattern = escapeRegex(String(query.search).trim());
    const regex = { $regex: pattern, $options: 'i' };
    filter.$or = [{ eventType: regex }, { pageUrl: regex }, { sessionId: regex }];
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  return {
    filter,
    sort: { occurredAt: -1, createdAt: -1 },
    page,
    limit,
    skip,
  };
}

/**
 * List activities across accounts (or scoped to SalesRep assigned companies).
 * @param {object} query
 * @param {object|null} [currentUser]
 */
async function listActivities(query = {}, currentUser = null) {
  assertDatabaseReady();

  const options = buildActivityQueryOptions(query);

  if (currentUser && currentUser.role === ROLES.SALES_REP) {
    if (options.filter.companyId) {
      const company = await Company.findById(options.filter.companyId).select('_id assignedTo');
      if (!company) {
        throw new AppError('Company not found', 404);
      }
      assertSalesRepCompanyAccess(company, currentUser, 'view');
    } else {
      const assignedCompanies = await Company.find({ assignedTo: currentUser._id }).select('_id');
      const assignedIds = assignedCompanies.map((c) => c._id);
      if (assignedIds.length === 0) {
        return {
          activities: [],
          total: 0,
          page: options.page,
          limit: options.limit,
          totalPages: 0,
        };
      }
      options.filter.companyId = { $in: assignedIds };
    }
  }

  const [activities, total] = await Promise.all([
    Activity.find(options.filter)
      .sort(options.sort)
      .skip(options.skip)
      .limit(options.limit)
      .populate('companyId', 'name domain intentScore intentLevel')
      .populate('contactId', 'firstName lastName email jobTitle'),
    Activity.countDocuments(options.filter),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / options.limit);

  return {
    activities,
    total,
    page: options.page,
    limit: options.limit,
    totalPages,
  };
}

/**
 * Fetch chronological Activity Timeline for a single company.
 * @param {string} companyId
 * @param {object} query
 * @param {object|null} [currentUser]
 */
async function getCompanyActivities(companyId, query = {}, currentUser = null) {
  assertDatabaseReady();

  const company = await Company.findById(companyId).select(
    '_id name domain assignedTo intentScore intentLevel scoreBreakdown'
  );
  if (!company) {
    throw new AppError('Company not found', 404);
  }

  assertSalesRepCompanyAccess(company, currentUser, 'view');

  const result = await listActivities({ ...query, companyId }, currentUser);
  return {
    company,
    ...result,
  };
}

module.exports = {
  normalizeDomainInput,
  buildActivityQueryOptions,
  trackActivity,
  listActivities,
  getCompanyActivities,
};
