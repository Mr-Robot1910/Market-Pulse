process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_key_for_marketpulse';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const createApp = require('../app');
const env = require('../config/env');
const models = require('../models');
const leadService = require('../services/lead.service');
const { LEAD_STATUSES, LEAD_STATUS_TRANSITIONS, ROLES } = require('../utils/constants');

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

describe('Lead Model, Transitions, RBAC & Notifications (Offline)', () => {
  const origUserFindById = models.User.findById;
  const origCompanyFindById = models.Company.findById;
  const origContactFindById = models.Contact.findById;
  const origLeadFind = models.Lead.find;
  const origLeadCount = models.Lead.countDocuments;
  const origLeadFindById = models.Lead.findById;
  const origLeadCreate = models.Lead.create;
  const origLeadFindByIdAndUpdate = models.Lead.findByIdAndUpdate;
  const origLeadFindByIdAndDelete = models.Lead.findByIdAndDelete;
  const origNotificationCreate = models.Notification.create;

  afterEach(() => {
    models.User.findById = origUserFindById;
    models.Company.findById = origCompanyFindById;
    models.Contact.findById = origContactFindById;
    models.Lead.find = origLeadFind;
    models.Lead.countDocuments = origLeadCount;
    models.Lead.findById = origLeadFindById;
    models.Lead.create = origLeadCreate;
    models.Lead.findByIdAndUpdate = origLeadFindByIdAndUpdate;
    models.Lead.findByIdAndDelete = origLeadFindByIdAndDelete;
    models.Notification.create = origNotificationCreate;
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

  it('defines Lead statuses (including Converted) and required schema indexes', () => {
    assert.deepEqual(LEAD_STATUSES, [
      'New',
      'Contacted',
      'Qualified',
      'Proposal',
      'Negotiation',
      'Converted',
      'Lost',
    ]);

    const leadIndexes = models.Lead.schema.indexes().map(([keys]) => keys);
    assert.ok(leadIndexes.some((k) => k.companyId === 1 && Object.keys(k).length === 1));
    assert.ok(leadIndexes.some((k) => k.status === 1 && Object.keys(k).length === 1));
    assert.ok(leadIndexes.some((k) => k.assignedTo === 1 && Object.keys(k).length === 1));
    assert.ok(leadIndexes.some((k) => k.createdAt === -1 && Object.keys(k).length === 1));
  });

  it('enforces all Lead status transitions and rejects invalid transitions with 400', () => {
    const validPairs = [
      ['New', 'Contacted'],
      ['New', 'Lost'],
      ['Contacted', 'Qualified'],
      ['Contacted', 'Lost'],
      ['Qualified', 'Proposal'],
      ['Qualified', 'Lost'],
      ['Proposal', 'Negotiation'],
      ['Proposal', 'Converted'],
      ['Proposal', 'Lost'],
      ['Negotiation', 'Converted'],
      ['Negotiation', 'Lost'],
      ['Lost', 'New'],
    ];

    for (const [from, to] of validPairs) {
      assert.doesNotThrow(() => leadService.validateStatusTransition(from, to));
    }

    const invalidPairs = [
      ['New', 'Qualified'],
      ['New', 'Converted'],
      ['New', 'New'],
      ['Contacted', 'Proposal'],
      ['Contacted', 'Converted'],
      ['Qualified', 'Converted'],
      ['Lost', 'Contacted'],
      ['Lost', 'Converted'],
      ['Converted', 'New'],
      ['Converted', 'Lost'],
      ['Converted', 'Converted'],
    ];

    for (const [from, to] of invalidPairs) {
      assert.throws(
        () => leadService.validateStatusTransition(from, to),
        (err) => err.statusCode === 400
      );
    }

    assert.deepEqual(LEAD_STATUS_TRANSITIONS.Converted, []);
  });

  it('validates company is not archived and contact belongs to lead company', async () => {
    const companyA = new mongoose.Types.ObjectId();
    const companyB = new mongoose.Types.ObjectId();
    const contactB = new mongoose.Types.ObjectId();

    await withReadyState(1, async () => {
      // Archived company -> 400
      models.Company.findById = () => ({
        select: async () => ({ _id: companyA, name: 'Old Jewels', isArchived: true }),
      });
      await assert.rejects(
        () => leadService.createLead({ companyId: companyA.toString() }),
        (err) => err.statusCode === 400 && /archived/i.test(err.message)
      );

      // Contact belonging to different company -> 400
      models.Company.findById = () => ({
        select: async () => ({ _id: companyA, name: 'Zaveri Jewels', isArchived: false }),
      });
      models.Contact.findById = () => ({
        select: async () => ({
          _id: contactB,
          companyId: companyB,
          firstName: 'Meera',
          lastName: 'Shah',
        }),
      });
      await assert.rejects(
        () =>
          leadService.createLead({
            companyId: companyA.toString(),
            contactId: contactB.toString(),
          }),
        (err) => err.statusCode === 400 && /does not belong/i.test(err.message)
      );
    });
  });

  it('creates Notification documents on lead assignment and status transition', async () => {
    const companyId = new mongoose.Types.ObjectId();
    const contactId = new mongoose.Types.ObjectId();
    const managerId = new mongoose.Types.ObjectId();
    const repId = new mongoose.Types.ObjectId();
    const leadId = new mongoose.Types.ObjectId();
    const notifications = [];

    await withReadyState(1, async () => {
      models.Company.findById = () => ({
        select: async () => ({ _id: companyId, name: 'Zaveri Jewels', isArchived: false }),
      });
      models.Contact.findById = () => ({
        select: async () => ({ _id: contactId, companyId }),
      });
      models.User.findById = () => ({
        select: async () => ({ _id: repId, name: 'Priya', role: ROLES.SALES_REP, isActive: true }),
      });
      models.Lead.create = async (doc) => ({ _id: leadId, ...doc });
      models.Notification.create = async (doc) => {
        notifications.push(doc);
        return { _id: new mongoose.Types.ObjectId(), ...doc };
      };

      const created = await leadService.createLead(
        {
          companyId: companyId.toString(),
          contactId: contactId.toString(),
          assignedTo: repId.toString(),
          title: 'Zaveri ERP Deal',
          estimatedValue: 1200000,
        },
        { _id: managerId, role: ROLES.SALES_MANAGER }
      );

      assert.equal(created.status, 'New');
      assert.equal(notifications.length, 1);
      assert.equal(notifications[0].type, 'lead_assigned');
      assert.equal(notifications[0].userId.toString(), repId.toString());
      assert.equal(notifications[0].relatedEntityId.toString(), leadId.toString());

      // Status transition creates status-change notification
      models.Lead.findById = async () => ({
        _id: leadId,
        title: 'Zaveri ERP Deal',
        status: 'New',
        assignedTo: repId,
        createdBy: managerId,
      });
      models.Lead.findByIdAndUpdate = async (_id, update) => ({
        _id: leadId,
        title: 'Zaveri ERP Deal',
        status: update.status,
        assignedTo: repId,
        createdBy: managerId,
      });

      const transitioned = await leadService.transitionLeadStatus(
        leadId.toString(),
        'Contacted',
        { _id: repId, role: ROLES.SALES_REP }
      );
      assert.equal(transitioned.status, 'Contacted');
      assert.equal(notifications.length, 2);
      assert.equal(notifications[1].type, 'system');
      assert.match(notifications[1].message, /New to Contacted/);
    });
  });

  it('enforces SalesRep scoping, assignment RBAC, MarketingManager read-only, and Admin-only DELETE', async () => {
    const app = createApp();
    const repA = new mongoose.Types.ObjectId();
    const repB = new mongoose.Types.ObjectId();
    const leadId = new mongoose.Types.ObjectId();
    const companyId = new mongoose.Types.ObjectId();

    const unauth = await invokeExpressApp(app, 'GET', '/api/leads');
    assert.equal(unauth.status, 401);

    // MarketingManager read-only: GET allowed, POST/PATCH/DELETE -> 403
    const { token: mktToken } = mockAuthUser(ROLES.MARKETING_MANAGER);
    const mktCreate = await invokeExpressApp(app, 'POST', '/api/leads', {
      headers: { authorization: `Bearer ${mktToken}` },
      body: { companyId: companyId.toString(), title: 'Test Lead' },
    });
    assert.equal(mktCreate.status, 403);

    const mktStatus = await invokeExpressApp(app, 'PATCH', `/api/leads/${leadId}/status`, {
      headers: { authorization: `Bearer ${mktToken}` },
      body: { status: 'Contacted' },
    });
    assert.equal(mktStatus.status, 403);

    // SalesManager cannot delete (DELETE is Admin only)
    const { token: mgrToken } = mockAuthUser(ROLES.SALES_MANAGER);
    const mgrDelete = await invokeExpressApp(app, 'DELETE', `/api/leads/${leadId}`, {
      headers: { authorization: `Bearer ${mgrToken}` },
    });
    assert.equal(mgrDelete.status, 403);

    // SalesRep scoping in listLeads, getLeadById, updateLead, and assignment blocking
    await withReadyState(1, async () => {
      let capturedFilter = null;
      models.Lead.find = (filter) => {
        capturedFilter = filter;
        return {
          sort: () => ({
            skip: () => ({
              limit: () => ({
                populate: () => ({
                  populate: () => ({
                    populate: () => ({
                      populate: async () => [],
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      };
      models.Lead.countDocuments = async () => 0;

      await leadService.listLeads({}, { _id: repA, role: ROLES.SALES_REP });
      assert.equal(capturedFilter.assignedTo.toString(), repA.toString());

      // SalesRep cannot view unassigned lead
      models.Lead.findById = () => ({
        populate: () => ({
          populate: () => ({
            populate: () => ({
              populate: () => ({
                populate: async () => ({
                  _id: leadId,
                  assignedTo: { _id: repB },
                }),
              }),
            }),
          }),
        }),
      });
      await assert.rejects(
        () => leadService.getLeadById(leadId.toString(), { _id: repA, role: ROLES.SALES_REP }),
        (err) => err.statusCode === 403
      );

      // SalesRep cannot assign lead to another rep on create or update
      models.Company.findById = () => ({
        select: async () => ({ _id: companyId, name: 'OrnaGold', isArchived: false }),
      });
      await assert.rejects(
        () =>
          leadService.createLead(
            { companyId: companyId.toString(), assignedTo: repB.toString() },
            { _id: repA, role: ROLES.SALES_REP }
          ),
        (err) => err.statusCode === 403
      );

      models.Lead.findById = async () => ({
        _id: leadId,
        status: 'New',
        assignedTo: repA,
      });
      await assert.rejects(
        () =>
          leadService.updateLead(
            leadId.toString(),
            { assignedTo: repB.toString() },
            { _id: repA, role: ROLES.SALES_REP }
          ),
        (err) => err.statusCode === 403
      );
    });
  });

  it('appends timestamped notes via addLeadNote and deletes via Admin-only deleteLead', async () => {
    const leadId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();

    await withReadyState(1, async () => {
      models.Lead.findById = async () => ({
        _id: leadId,
        assignedTo: adminId,
      });

      let pushedNote = null;
      models.Lead.findByIdAndUpdate = async (_id, update) => {
        pushedNote = update.$push.notes;
        return {
          _id: leadId,
          notes: [pushedNote],
        };
      };

      const withNote = await leadService.addLeadNote(
        leadId.toString(),
        'Discussed GST hallmarking compliance module.',
        { _id: adminId, role: ROLES.ADMIN }
      );
      assert.equal(withNote.notes.length, 1);
      assert.equal(pushedNote.text, 'Discussed GST hallmarking compliance module.');
      assert.equal(pushedNote.createdBy.toString(), adminId.toString());

      models.Lead.findByIdAndDelete = async (id) => ({ _id: id });
      const deleted = await leadService.deleteLead(leadId.toString());
      assert.equal(deleted._id.toString(), leadId.toString());
    });
  });
});
