const env = require('../config/env');
const { Activity, Company, Notification, User } = require('../models');
const AppError = require('../utils/AppError');
const {
  EVENT_WEIGHTS,
  INTENT_LEVELS,
  INTENT_LOOKBACK_DAYS,
  INTENT_THRESHOLDS,
  ROLES,
} = require('../utils/constants');
const { assertDatabaseReady } = require('../utils/queryHelpers');

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Return base intent points for a tracked website event type.
 * @param {string} eventType
 * @returns {number}
 */
function getEventPoints(eventType) {
  return EVENT_WEIGHTS[eventType] ?? EVENT_WEIGHTS.HOMEPAGE_VISIT;
}

/**
 * Compute recency decay multiplier from event age in days (used only when
 * INTENT_RECENCY_DECAY_ENABLED is turned on).
 * @param {Date|string|number} occurredAt
 * @param {Date} [now]
 * @returns {number}
 */
function getRecencyMultiplier(occurredAt, now = new Date()) {
  const eventDate = occurredAt ? new Date(occurredAt) : now;
  if (Number.isNaN(eventDate.getTime())) {
    return 1;
  }

  const ageDays = Math.max(0, (now.getTime() - eventDate.getTime()) / MS_PER_DAY);
  if (ageDays <= 7) return 1.0;
  if (ageDays <= 14) return 0.75;
  if (ageDays <= 30) return 0.5;
  if (ageDays <= 60) return 0.25;
  if (ageDays <= INTENT_LOOKBACK_DAYS) return 0.1;
  return 0;
}

/**
 * Derive Low (0-39) | Medium (40-69) | High (70-100) intent tier.
 * @param {number} intentScore
 * @returns {'Low'|'Medium'|'High'}
 */
function deriveIntentLevel(intentScore) {
  if (intentScore >= INTENT_THRESHOLDS.HIGH_MIN) {
    return INTENT_LEVELS.HIGH;
  }
  if (intentScore >= INTENT_THRESHOLDS.MEDIUM_MIN) {
    return INTENT_LEVELS.MEDIUM;
  }
  return INTENT_LEVELS.LOW;
}

/**
 * Pure scoring function computing intentScore (0-100), intentLevel, and explainable
 * scoreBreakdown from an array of Activity records.
 * Recency decay is disabled by default (controlled by env.INTENT_RECENCY_DECAY_ENABLED).
 * @param {Array<object>} activities
 * @param {object|Date} [optionsOrNow]
 * @returns {{ intentScore: number, intentLevel: string, scoreBreakdown: object }}
 */
function computeIntentFromActivities(activities = [], optionsOrNow = {}) {
  const opts =
    optionsOrNow instanceof Date
      ? { now: optionsOrNow }
      : optionsOrNow || {};
  const now = opts.now instanceof Date ? opts.now : new Date();
  const applyRecencyDecay =
    typeof opts.applyRecencyDecay === 'boolean'
      ? opts.applyRecencyDecay
      : env.INTENT_RECENCY_DECAY_ENABLED;

  const byEventType = {};
  let rawWeightedSum = 0;
  let totalEvents = 0;
  let recentEvents7d = 0;
  let lastActivityAt = null;

  for (const activity of activities) {
    if (!activity) continue;
    const eventType = activity.eventType || 'HOMEPAGE_VISIT';
    const basePoints =
      typeof activity.points === 'number' && Number.isFinite(activity.points) && activity.points >= 0
        ? activity.points
        : getEventPoints(eventType);

    const occurredAt = activity.occurredAt || activity.createdAt || now;
    const eventTime = new Date(occurredAt);
    const multiplier = applyRecencyDecay ? getRecencyMultiplier(eventTime, now) : 1.0;

    if (
      !Number.isNaN(eventTime.getTime()) &&
      (!lastActivityAt || eventTime.getTime() > lastActivityAt.getTime())
    ) {
      lastActivityAt = eventTime;
    }

    if (multiplier <= 0) {
      continue;
    }

    totalEvents += 1;
    const ageDays = Number.isNaN(eventTime.getTime())
      ? 0
      : Math.max(0, (now.getTime() - eventTime.getTime()) / MS_PER_DAY);
    if (ageDays <= 7) {
      recentEvents7d += 1;
    }

    const weightedPoints = basePoints * multiplier;
    rawWeightedSum += weightedPoints;

    if (!byEventType[eventType]) {
      byEventType[eventType] = {
        count: 0,
        basePoints: 0,
        weightedPoints: 0,
      };
    }

    byEventType[eventType].count += 1;
    byEventType[eventType].basePoints = Math.round(byEventType[eventType].basePoints + basePoints);
    byEventType[eventType].weightedPoints =
      Math.round((byEventType[eventType].weightedPoints + weightedPoints) * 10) / 10;
  }

  const rawScore = Math.round(rawWeightedSum);
  const intentScore = Math.min(100, Math.max(0, rawScore));
  const intentLevel = deriveIntentLevel(intentScore);

  return {
    intentScore,
    intentLevel,
    scoreBreakdown: {
      byEventType,
      rawScore,
      cappedScore: intentScore,
      totalEvents,
      recentEvents7d,
      recencyDecayApplied: applyRecencyDecay,
      lastActivityAt: lastActivityAt ? lastActivityAt.toISOString() : null,
    },
  };
}

/**
 * Notify assigned account owner and Sales/Marketing managers when an account crosses
 * upward into Medium or High buying intent.
 * @param {object} params
 */
async function emitIntentSpikeNotifications({
  company,
  previousLevel,
  previousScore,
  nextScore,
  nextLevel,
}) {
  const crossedToHigh =
    nextLevel === INTENT_LEVELS.HIGH && previousLevel !== INTENT_LEVELS.HIGH;
  const crossedToMedium =
    nextLevel === INTENT_LEVELS.MEDIUM && previousLevel === INTENT_LEVELS.LOW;

  if (!crossedToHigh && !crossedToMedium) {
    return [];
  }

  const recipientIds = new Set();
  if (company.assignedTo) {
    const ownerId = company.assignedTo._id
      ? company.assignedTo._id.toString()
      : company.assignedTo.toString();
    recipientIds.add(ownerId);
  }

  const managers = await User.find({
    role: { $in: [ROLES.SALES_MANAGER, ROLES.MARKETING_MANAGER] },
    isActive: true,
  }).select('_id');

  for (const mgr of managers || []) {
    if (mgr?._id) {
      recipientIds.add(mgr._id.toString());
    }
  }

  if (recipientIds.size === 0) {
    const admins = await User.find({ role: ROLES.ADMIN, isActive: true }).select('_id');
    for (const admin of admins || []) {
      if (admin?._id) {
        recipientIds.add(admin._id.toString());
      }
    }
  }

  if (recipientIds.size === 0) {
    return [];
  }

  const message = `${company.name} reached ${nextLevel} buying intent (${nextScore}/100, up from ${previousScore}).`;

  const created = await Promise.all(
    Array.from(recipientIds).map((userId) =>
      Notification.create({
        userId,
        type: 'intent_spike',
        message,
        relatedEntityType: 'Company',
        relatedEntityId: company._id,
      })
    )
  );

  return created;
}

/**
 * Recompute and persist a company's intentScore, intentLevel, and scoreBreakdown
 * from its tracked Activity documents.
 * @param {string|import('mongoose').Types.ObjectId} companyId
 * @param {object|Date} [optionsOrNow]
 */
async function recalculateCompanyIntent(companyId, optionsOrNow = {}) {
  assertDatabaseReady();

  const opts =
    optionsOrNow instanceof Date
      ? { now: optionsOrNow }
      : optionsOrNow || {};
  const now = opts.now instanceof Date ? opts.now : new Date();
  const applyRecencyDecay =
    typeof opts.applyRecencyDecay === 'boolean'
      ? opts.applyRecencyDecay
      : env.INTENT_RECENCY_DECAY_ENABLED;

  const company = await Company.findById(companyId).select(
    '_id name domain intentScore intentLevel assignedTo isArchived'
  );
  if (!company) {
    throw new AppError('Company not found', 404);
  }

  const query = { companyId: company._id };
  if (applyRecencyDecay) {
    query.occurredAt = { $gte: new Date(now.getTime() - INTENT_LOOKBACK_DAYS * MS_PER_DAY) };
  }

  const activities = await Activity.find(query).sort({ occurredAt: -1 });

  const previousScore = Number(company.intentScore) || 0;
  const previousLevel = company.intentLevel || INTENT_LEVELS.LOW;
  const computed = computeIntentFromActivities(activities, { now, applyRecencyDecay });

  const updatedCompany = await Company.findByIdAndUpdate(
    company._id,
    {
      intentScore: computed.intentScore,
      intentLevel: computed.intentLevel,
      scoreBreakdown: computed.scoreBreakdown,
    },
    { new: true, runValidators: true }
  );

  const notifications = await emitIntentSpikeNotifications({
    company,
    previousLevel,
    previousScore,
    nextScore: computed.intentScore,
    nextLevel: computed.intentLevel,
  });

  return {
    company: updatedCompany || {
      _id: company._id,
      name: company.name,
      domain: company.domain,
      ...computed,
    },
    previousScore,
    previousLevel,
    spikeTriggered: notifications.length > 0,
    notificationsCreated: notifications.length,
    ...computed,
  };
}

module.exports = {
  getEventPoints,
  getRecencyMultiplier,
  deriveIntentLevel,
  computeIntentFromActivities,
  emitIntentSpikeNotifications,
  recalculateCompanyIntent,
};
