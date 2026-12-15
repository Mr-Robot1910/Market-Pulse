const contactService = require('../services/contact.service');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * GET /api/contacts
 */
const listContacts = asyncHandler(async (req, res) => {
  const result = await contactService.listContacts(req.query, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Contacts retrieved successfully',
  });
});

/**
 * GET /api/contacts/:id
 */
const getContactById = asyncHandler(async (req, res) => {
  const contact = await contactService.getContactById(req.params.id, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: contact,
    message: 'Contact retrieved successfully',
  });
});

/**
 * POST /api/contacts
 */
const createContact = asyncHandler(async (req, res) => {
  const contact = await contactService.createContact(req.body, req.user);
  return sendSuccess(res, {
    statusCode: 201,
    data: contact,
    message: 'Contact created successfully',
  });
});

/**
 * PUT / PATCH /api/contacts/:id
 */
const updateContact = asyncHandler(async (req, res) => {
  const contact = await contactService.updateContact(req.params.id, req.body, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: contact,
    message: 'Contact updated successfully',
  });
});

/**
 * DELETE /api/contacts/:id
 */
const deleteContact = asyncHandler(async (req, res) => {
  const contact = await contactService.deleteContact(req.params.id, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    data: contact,
    message: 'Contact deleted successfully',
  });
});

module.exports = {
  listContacts,
  getContactById,
  createContact,
  updateContact,
  deleteContact,
};
