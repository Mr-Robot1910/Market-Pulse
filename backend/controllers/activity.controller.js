const activityService = require('../services/activity.service');
const { recalculateCompanyIntent } = require('../services/intentScoring.service');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * POST /api/activities (public website & demo-site tracking ingestion)
 * Returns 200 with "duplicate ignored" if eventId was already processed.
 */
const trackActivity = asyncHandler(async (req, res) => {
  const result = await activityService.trackActivity(req.body, null);

  if (result.duplicate) {
    return sendSuccess(res, {
      statusCode: 200,
      data: {
        duplicate: true,
        ignored: true,
        eventId: result.eventId,
      },
      message: 'duplicate ignored',
    });
  }

  return sendSuccess(res, {
    statusCode: 201,
    data: {
      activity: result.activity,
      eventId: result.activity.eventId,
      eventType: result.activity.eventType,
      points: result.activity.points,
      occurredAt: result.activity.occurredAt,
      companyIntent: {
        companyId: result.companyIntent.companyId,
        name: result.companyIntent.name,
        domain: result.companyIntent.domain,
        intentScore: result.companyIntent.intentScore,
        intentLevel: result.companyIntent.intentLevel,
        scoreBreakdown: result.companyIntent.scoreBreakdown,
        spikeTriggered: result.companyIntent.spikeTriggered,
      },
    },
    message: 'Activity tracked and intent score updated',
  });
});

/**
 * GET /api/activities
 */
const listActivities = asyncHandler(async (req, res) => {
  const result = await activityService.listActivities(req.query, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Activities retrieved successfully',
  });
});

/**
 * GET /api/activities/company/:companyId
 */
const getCompanyActivities = asyncHandler(async (req, res) => {
  const result = await activityService.getCompanyActivities(
    req.params.companyId,
    req.query,
    req.user
  );
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Company activity timeline retrieved successfully',
  });
});

/**
 * POST /api/activities/company/:companyId/recalculate
 */
const recalculateIntent = asyncHandler(async (req, res) => {
  const result = await recalculateCompanyIntent(req.params.companyId);
  return sendSuccess(res, {
    statusCode: 200,
    data: {
      companyId: result.company._id,
      intentScore: result.intentScore,
      intentLevel: result.intentLevel,
      scoreBreakdown: result.scoreBreakdown,
      spikeTriggered: result.spikeTriggered,
    },
    message: 'Buying intent score recalculated',
  });
});

module.exports = {
  trackActivity,
  listActivities,
  getCompanyActivities,
  recalculateIntent,
};
