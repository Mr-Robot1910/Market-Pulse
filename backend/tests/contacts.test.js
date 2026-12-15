process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_key_for_marketpulse';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const createApp = require('../app');
const env = require('../config/env');
const models = require('../models');
const companyService = require('../services/company.service');
const contactService = require('../services/contact.service');
const { ROLES } = require('../utils/constants');

function invokeExpressApp(app, method, url, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = '127.0.0.1';
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = { host: 'localhost', ...headers };

    let payloadBuffer = null;
    if (body !== null && body !== undefined) {
      const jsonStr = typeof body === 'string' ? body : JSON.stringify(body);
      payloadBuffer = Buffer.from(jsonStr, 'utf8');
      if (!req.headers['content-type']) {
        req.headers['content-type'] = 'application/json';
      }
      req.headers['content-length'] = String(payloadBuffer.length);
    }

    const res = new http.ServerResponse(req);
    const chunks = [];

    res.assignSocket(socket);
    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return originalWrite(chunk, encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      const raw = Buffer.concat(chunks).toString('utf8');
      const bodyStart = raw.indexOf('\r\n\r\n');
      const bodyText = bodyStart >= 0 ? raw.slice(bodyStart + 4) : raw;
      originalEnd(chunk, encoding, cb);
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        json: bodyText ? JSON.parse(bodyText) : null,
      });
    };

    res.on('error', reject);
    app(req, res);

    if (payloadBuffer) {
      req.push(payloadBuffer);
    }
    req.push(null);
    socket.end();
  });
}

function withReadyState(state, fn) {
  const originalDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => state,
  });

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (originalDesc) {
        Object.defineProperty(mongoose.connection, 'readyState', originalDesc);
      } else {
        delete mongoose.connection.readyState;
      }
    });
}

describe('Contact Service Logic & RBAC (Offline)', () => {
  const origUserFindById = models.User.findById;
  const origUserFind = models.User.find;
  const origCompanyFind = models.Company.find;
  const origCompanyFindById = models.Company.findById;
  const origCompanyFindOne = models.Company.findOne;
  const origContactFind = models.Contact.find;
  const origContactCount = models.Contact.countDocuments;
  const origContactFindById = models.Contact.findById;
  const origContactCreate = models.Contact.create;
  const origContactUpdateMany = models.Contact.updateMany;
  const origContactFindByIdAndUpdate = models.Contact.findByIdAndUpdate;
  const origContactFindByIdAndDelete = models.Contact.findByIdAndDelete;

  afterEach(() => {
    models.User.findById = origUserFindById;
    models.User.find = origUserFind;
    models.Company.find = origCompanyFind;
    models.Company.findById = origCompanyFindById;
    models.Company.findOne = origCompanyFindOne;
    models.Contact.find = origContactFind;
    models.Contact.countDocuments = origContactCount;
    models.Contact.findById = origContactFindById;
    models.Contact.create = origContactCreate;
    models.Contact.updateMany = origContactUpdateMany;
    models.Contact.findByIdAndUpdate = origContactFindByIdAndUpdate;
    models.Contact.findByIdAndDelete = origContactFindByIdAndDelete;
  });

  function mockAuthUser(role, id = new mongoose.Types.ObjectId()) {
    const token = jwt.sign({ id: id.toString(), role }, env.JWT_SECRET, { expiresIn: '1h' });
    models.User.findById = () => ({
      select: async () => ({
        _id: id,
        name: `${role} User`,
        email: `${role.toLowerCase()}@marketpulse.in`,
        role,
        isActive: true,
      }),
    });
    return { token, id };
  }

  it('buildContactQueryOptions builds search, companyId, isPrimary, sort, and pagination', () => {
    const companyId = new mongoose.Types.ObjectId().toString();
    const opts = contactService.buildContactQueryOptions({
      search: 'Rajesh (CFO)',
      companyId,
      isPrimary: 'true',
      department: 'Finance',
      sortBy: 'firstName',
      sortOrder: 'asc',
      page: '2',
      limit: '15',
    });

    assert.equal(opts.filter.companyId, companyId);
    assert.equal(opts.filter.isPrimary, true);
    assert.deepEqual(opts.filter.department, { $regex: '^Finance$', $options: 'i' });
    assert.equal(opts.filter.$or.length, 4);
    assert.deepEqual(opts.filter.$or[0], {
      firstName: { $regex: 'Rajesh \\(CFO\\)', $options: 'i' },
    });
    assert.deepEqual(opts.sort, { firstName: 1, _id: -1 });
    assert.equal(opts.page, 2);
    assert.equal(opts.limit, 15);
    assert.equal(opts.skip, 15);
  });

  it('createContact validates company existence, blocks archived companies, and clears old primary', async () => {
    const companyId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    await withReadyState(1, async () => {
      models.Company.findById = () => ({ select: async () => null });
      await assert.rejects(
        () =>
          contactService.createContact({
            companyId: companyId.toString(),
            firstName: 'Rajesh',
            lastName: 'Zaveri',
            email: 'rajesh@zaveri.in',
          }),
        (err) => err.statusCode === 404
      );

      models.Company.findById = () => ({
        select: async () => ({ _id: companyId, isArchived: true, assignedTo: userId }),
      });
      await assert.rejects(
        () =>
          contactService.createContact({
            companyId: companyId.toString(),
            firstName: 'Rajesh',
            lastName: 'Zaveri',
            email: 'rajesh@zaveri.in',
          }),
        (err) => err.statusCode === 400
      );

      let demotedCalled = false;
      models.Company.findById = () => ({
        select: async () => ({ _id: companyId, isArchived: false, assignedTo: userId }),
      });
      models.Contact.updateMany = async (filter, update) => {
        demotedCalled =
          String(filter.companyId) === companyId.toString() &&
          update.$set.isPrimary === false;
      };
      models.Contact.create = async (doc) => ({
        _id: new mongoose.Types.ObjectId(),
        ...doc,
      });

      const created = await contactService.createContact(
        {
          companyId: companyId.toString(),
          firstName: 'Rajesh',
          lastName: 'Zaveri',
          email: 'RAJESH@ZAVERI.IN ',
          isPrimary: true,
        },
        { _id: userId, role: ROLES.SALES_REP }
      );

      assert.equal(demotedCalled, true);
      assert.equal(created.email, 'rajesh@zaveri.in');
      assert.equal(created.isPrimary, true);
    });
  });

  it('SalesRep cannot view, create, update, or delete contacts of unassigned companies', async () => {
    const repId = new mongoose.Types.ObjectId();
    const otherRepId = new mongoose.Types.ObjectId();
    const companyId = new mongoose.Types.ObjectId();
    const contactId = new mongoose.Types.ObjectId();
    const repUser = { _id: repId, role: ROLES.SALES_REP };

    await withReadyState(1, async () => {
      models.Company.findById = () => ({
        select: async () => ({ _id: companyId, isArchived: false, assignedTo: otherRepId }),
      });
      await assert.rejects(
        () =>
          contactService.createContact(
            {
              companyId: companyId.toString(),
              firstName: 'Meera',
              lastName: 'Shah',
              email: 'meera@ornagold.in',
            },
            repUser
          ),
        (err) => err.statusCode === 403
      );

      models.Contact.findById = () => ({
        populate: () => ({
          populate: async () => ({
            _id: contactId,
            companyId: { _id: companyId, assignedTo: otherRepId },
          }),
        }),
      });
      await assert.rejects(
        () => contactService.getContactById(contactId.toString(), repUser),
        (err) => err.statusCode === 403
      );

      models.Contact.findById = () => ({
        populate: async () => ({
          _id: contactId,
          companyId: { _id: companyId, assignedTo: otherRepId },
        }),
      });
      await assert.rejects(
        () => contactService.updateContact(contactId.toString(), { jobTitle: 'CFO' }, repUser),
        (err) => err.statusCode === 403
      );
      await assert.rejects(
        () => contactService.deleteContact(contactId.toString(), repUser),
        (err) => err.statusCode === 403
      );
    });
  });

  it('listContacts scopes SalesRep queries to assigned companies', async () => {
    const repId = new mongoose.Types.ObjectId();
    const assignedCompanyId = new mongoose.Types.ObjectId();
    const unassignedCompanyId = new mongoose.Types.ObjectId();
    const repUser = { _id: repId, role: ROLES.SALES_REP };

    await withReadyState(1, async () => {
      models.Company.find = () => ({
        select: async () => [{ _id: assignedCompanyId }],
      });

      const emptyRes = await contactService.listContacts(
        { companyId: unassignedCompanyId.toString() },
        repUser
      );
      assert.deepEqual(emptyRes.contacts, []);
      assert.equal(emptyRes.total, 0);

      let capturedFilter = null;
      models.Contact.find = (filter) => {
        capturedFilter = filter;
        return {
          sort: () => ({
            skip: () => ({
              limit: () => ({
                populate: () => ({
                  populate: async () => [{ firstName: 'Rajesh' }],
                }),
              }),
            }),
          }),
        };
      };
      models.Contact.countDocuments = async () => 1;

      const listRes = await contactService.listContacts({}, repUser);
      assert.equal(listRes.contacts.length, 1);
      assert.equal(capturedFilter.companyId.$in[0].toString(), assignedCompanyId.toString());
    });
  });

  it('Contact HTTP routes enforce JWT, MarketingManager read-only RBAC, and validation', async () => {
    const app = createApp();

    const unauth = await invokeExpressApp(app, 'GET', '/api/contacts');
    assert.equal(unauth.status, 401);

    const { token: mktToken } = mockAuthUser(ROLES.MARKETING_MANAGER);
    const mktCreate = await invokeExpressApp(app, 'POST', '/api/contacts', {
      headers: { authorization: `Bearer ${mktToken}` },
      body: {
        companyId: new mongoose.Types.ObjectId().toString(),
        firstName: 'Rajesh',
        lastName: 'Zaveri',
        email: 'rajesh@zaveri.in',
      },
    });
    assert.equal(mktCreate.status, 403);

    const mktDelete = await invokeExpressApp(
      app,
      'DELETE',
      `/api/contacts/${new mongoose.Types.ObjectId().toString()}`,
      { headers: { authorization: `Bearer ${mktToken}` } }
    );
    assert.equal(mktDelete.status, 403);

    const { token: mgrToken } = mockAuthUser(ROLES.SALES_MANAGER);
    const badId = await invokeExpressApp(app, 'GET', '/api/contacts/invalid-id', {
      headers: { authorization: `Bearer ${mgrToken}` },
    });
    assert.equal(badId.status, 400);

    const badEmail = await invokeExpressApp(app, 'POST', '/api/contacts', {
      headers: { authorization: `Bearer ${mgrToken}` },
      body: {
        companyId: new mongoose.Types.ObjectId().toString(),
        firstName: 'Rajesh',
        lastName: 'Zaveri',
        email: 'not-an-email',
      },
    });
    assert.equal(badEmail.status, 400);
  });

  it('GET /api/users/assignees allows Admin and SalesManager, rejects SalesRep and MarketingManager', async () => {
    const app = createApp();

    const { token: repToken } = mockAuthUser(ROLES.SALES_REP);
    const repRes = await invokeExpressApp(app, 'GET', '/api/users/assignees', {
      headers: { authorization: `Bearer ${repToken}` },
    });
    assert.equal(repRes.status, 403);

    const { token: mktToken } = mockAuthUser(ROLES.MARKETING_MANAGER);
    const mktRes = await invokeExpressApp(app, 'GET', '/api/users/assignees', {
      headers: { authorization: `Bearer ${mktToken}` },
    });
    assert.equal(mktRes.status, 403);

    const { token: mgrToken } = mockAuthUser(ROLES.SALES_MANAGER);
    models.User.find = () => ({
      select: () => ({
        sort: async () => [{ _id: new mongoose.Types.ObjectId(), name: 'Priya', role: 'SalesRep' }],
      }),
    });

    await withReadyState(1, async () => {
      const mgrRes = await invokeExpressApp(app, 'GET', '/api/users/assignees', {
        headers: { authorization: `Bearer ${mgrToken}` },
      });
      assert.equal(mgrRes.status, 200);
      assert.equal(mgrRes.json.data.length, 1);
      assert.equal(mgrRes.json.data[0].name, 'Priya');
    });
  });

  it('companyService.updateCompany throws 409 when changing to another company domain', async () => {
    const companyId = new mongoose.Types.ObjectId().toString();
    models.Company.findOne = () => ({
      select: async () => ({ _id: new mongoose.Types.ObjectId(), domain: 'existing.in' }),
    });

    await withReadyState(1, async () => {
      await assert.rejects(
        () => companyService.updateCompany(companyId, { domain: 'existing.in' }),
        (err) => err.statusCode === 409
      );
    });
  });
});
