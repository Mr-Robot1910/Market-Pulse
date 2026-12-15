const leadService = require('../services/lead.service');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * GET /api/leads
 */
const listLeads = asyncHandler(async (req, res) => {
  const result = await leadService.listLeads(req.query, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Leads retrieved successfully',
  });
});

/**
 * GET /api/leads/:id
 */
const getLeadById = asyncHandler(async (req, res) => {
  const lead = await leadService.getLeadById(req.params.id, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: lead,
    message: 'Lead retrieved successfully',
  });
});

/**
 * POST /api/leads
 */
const createLead = asyncHandler(async (req, res) => {
  const lead = await leadService.createLead(req.body, req.user);
  return sendSuccess(res, {
    statusCode: 201,
    data: lead,
    message: 'Lead created successfully',
  });
});

/**
 * PUT /api/leads/:id
 */
const updateLead = asyncHandler(async (req, res) => {
  const lead = await leadService.updateLead(req.params.id, req.body, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: lead,
    message: 'Lead updated successfully',
  });
});

/**
 * PATCH /api/leads/:id/status
 */
const updateLeadStatus = asyncHandler(async (req, res) => {
  const lead = await leadService.transitionLeadStatus(
    req.params.id,
    req.body.status,
    req.user
  );
  return sendSuccess(res, {
    statusCode: 200,
    data: lead,
    message: 'Lead status updated successfully',
  });
});

/**
 * POST /api/leads/:id/notes
 */
const addLeadNote = asyncHandler(async (req, res) => {
  const lead = await leadService.addLeadNote(req.params.id, req.body.text, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: lead,
    message: 'Lead note added successfully',
  });
});

/**
 * DELETE /api/leads/:id (Admin only)
 */
const deleteLead = asyncHandler(async (req, res) => {
  const lead = await leadService.deleteLead(req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    data: lead,
    message: 'Lead deleted successfully',
  });
});

module.exports = {
  listLeads,
  getLeadById,
  createLead,
  updateLead,
  updateLeadStatus,
  addLeadNote,
  deleteLead,
};
