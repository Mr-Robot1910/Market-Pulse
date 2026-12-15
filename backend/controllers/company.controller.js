const companyService = require('../services/company.service');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * GET /api/companies
 */
const listCompanies = asyncHandler(async (req, res) => {
  const result = await companyService.listCompanies(req.query, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Companies retrieved successfully',
  });
});

/**
 * GET /api/companies/:id
 */
const getCompanyById = asyncHandler(async (req, res) => {
  const company = await companyService.getCompanyById(req.params.id, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: company,
    message: 'Company retrieved successfully',
  });
});

/**
 * POST /api/companies
 */
const createCompany = asyncHandler(async (req, res) => {
  const createdBy = req.user ? req.user._id : null;
  const company = await companyService.createCompany(req.body, createdBy);
  return sendSuccess(res, {
    statusCode: 201,
    data: company,
    message: 'Company created successfully',
  });
});

/**
 * PATCH / PUT /api/companies/:id
 */
const updateCompany = asyncHandler(async (req, res) => {
  const company = await companyService.updateCompany(req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    data: company,
    message: 'Company updated successfully',
  });
});

/**
 * DELETE /api/companies/:id (soft delete via isArchived)
 */
const archiveCompany = asyncHandler(async (req, res) => {
  const company = await companyService.archiveCompany(req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    data: company,
    message: 'Company archived successfully',
  });
});

module.exports = {
  listCompanies,
  getCompanyById,
  createCompany,
  updateCompany,
  archiveCompany,
};
