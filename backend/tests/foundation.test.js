process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_key_for_marketpulse';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { body } = require('express-validator');

const createApp = require('../app');
const { connectDB, ensureCompanyDomainIndex } = require('../config/db');
const { initSocket, getIO } = require('../config/socket');
const companyService = require('../services/company.service');
const models = require('../models');
const { verifyJWT, authorizeRoles } = require('../middleware/auth.middleware');
const validateObjectId = require('../middleware/validateObjectId.middleware');
const validateRequest = require('../middleware/validateRequest.middleware');
const { notFoundHandler, errorHandler } = require('../middleware/error.middleware');
const AppError = require('../utils/AppError');

function invokeExpressApp(app, method, url) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = { host: 'localhost' };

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
    socket.end();
  });
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('Mongoose Models & Indexes', () => {
  it('exports all 9 MarketPulse collections', () => {
    const expected = [
      'User',
      'Company',
      'Contact',
      'Lead',
      'Activity',
      'Campaign',
      'CampaignAccount',
      'Task',
      'Notification',
    ];
    for (const name of expected) {
      assert.ok(models[name], `Expected model ${name} to be exported`);
    }
  });

  it('strips passwordHash from User JSON serialization', () => {
    const user = new models.User({
      name: 'Priya Sharma',
      email: 'priya@marketpulse.in',
      passwordHash: 'hashed_secret',
      role: 'SalesRep',
    });
    const json = user.toJSON();
    assert.equal(json.passwordHash, undefined);
    assert.equal(json.email, 'priya@marketpulse.in');
    assert.equal(json.role, 'SalesRep');
    assert.equal(json.isActive, true);
  });

  it('enforces User role enum values', () => {
    const invalidUser = new models.User({
      name: 'Invalid Role User',
      email: 'bad@marketpulse.in',
      passwordHash: 'hashed',
      role: 'SuperHacker',
    });
    const err = invalidUser.validateSync();
    assert.ok(err);
    assert.ok(err.errors.role);
  });

  it('defines critical unique and compound indexes', () => {
    const activityIndexes = models.Activity.schema.indexes();
    assert.ok(
      models.Activity.schema.path('eventId').options.unique === true ||
        activityIndexes.some(([fields, opts]) => fields.eventId === 1 && opts.unique)
    );

    const campaignAccountIndexes = models.CampaignAccount.schema.indexes();
    assert.ok(
      campaignAccountIndexes.some(
        ([fields, opts]) => fields.campaignId === 1 && fields.companyId === 1 && opts.unique
      ),
      'CampaignAccount must enforce compound unique index on (campaignId, companyId)'
    );

    const notificationIndexes = models.Notification.schema.indexes();
    assert.ok(
      notificationIndexes.some(
        ([fields]) => fields.userId === 1 && fields.isRead === 1 && fields.createdAt === -1
      ),
      'Notification must define unread feed index'
    );
  });

  it('enforces Task XOR rule: exactly one of relatedCompany or relatedLead', async () => {
    const userId = new mongoose.Types.ObjectId();
    const companyId = new mongoose.Types.ObjectId();
    const leadId = new mongoose.Types.ObjectId();

    const taskNeither = new models.Task({
      title: 'Orphan task',
      assignedTo: userId,
      dueDate: new Date(),
    });
    await assert.rejects(() => taskNeither.validate(), /exactly one of relatedCompany or relatedLead/);

    const taskBoth = new models.Task({
      title: 'Ambiguous task',
      assignedTo: userId,
      relatedCompany: companyId,
      relatedLead: leadId,
      dueDate: new Date(),
    });
    await assert.rejects(() => taskBoth.validate(), /exactly one of relatedCompany or relatedLead/);

    const taskCompanyOnly = new models.Task({
      title: 'Follow up with Zaveri Jewels',
      assignedTo: userId,
      relatedCompany: companyId,
      dueDate: new Date(),
    });
    await taskCompanyOnly.validate();

    const taskLeadOnly = new models.Task({
      title: 'Send ERP quote',
      assignedTo: userId,
      relatedLead: leadId,
      dueDate: new Date(),
    });
    await taskLeadOnly.validate();
  });

  it('validates Campaign endDate >= startDate', async () => {
    const campaign = new models.Campaign({
      name: 'Q4 GST Push',
      channel: 'LinkedIn',
      startDate: new Date('2026-12-20'),
      endDate: new Date('2026-12-01'),
    });
    await assert.rejects(() => campaign.validate(), /endDate cannot be earlier than startDate/);
  });
});

describe('Core Middleware', () => {
  const originalFindById = models.User.findById;

  beforeEach(() => {
    models.User.findById = originalFindById;
  });

  afterEach(() => {
    models.User.findById = originalFindById;
  });

  it('validateObjectId rejects invalid ObjectIds with 400 and passes valid ones', () => {
    const mw = validateObjectId('id');

    let capturedErr = null;
    mw({ params: { id: 'not-an-id' } }, {}, (err) => {
      capturedErr = err;
    });
    assert.ok(capturedErr instanceof AppError);
    assert.equal(capturedErr.statusCode, 400);

    let passedErr = 'not-called';
    mw({ params: { id: new mongoose.Types.ObjectId().toString() } }, {}, (err) => {
      passedErr = err;
    });
    assert.equal(passedErr, undefined);
  });

  it('authorizeRoles enforces RBAC permissions', () => {
    const guard = authorizeRoles('Admin', 'SalesManager');

    let errNoUser = null;
    guard({}, {}, (err) => {
      errNoUser = err;
    });
    assert.equal(errNoUser.statusCode, 401);

    let errForbidden = null;
    guard({ user: { role: 'SalesRep' } }, {}, (err) => {
      errForbidden = err;
    });
    assert.equal(errForbidden.statusCode, 403);

    let errAllowed = 'not-called';
    guard({ user: { role: 'Admin' } }, {}, (err) => {
      errAllowed = err;
    });
    assert.equal(errAllowed, undefined);
  });

  it('verifyJWT validates Bearer token and checks active user', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const token = jwt.sign({ id: userId, role: 'Admin' }, process.env.JWT_SECRET, {
      expiresIn: '1h',
    });

    // Missing header -> 401
    let errMissing = null;
    await verifyJWT({ headers: {} }, {}, (err) => {
      errMissing = err;
    });
    assert.equal(errMissing.statusCode, 401);

    // Valid token + active user -> attaches req.user
    models.User.findById = () => ({
      select: async () => ({ _id: userId, name: 'Arjun', role: 'Admin', isActive: true }),
    });
    const req = { headers: { authorization: `Bearer ${token}` } };
    let errValid = 'not-called';
    await verifyJWT(req, {}, (err) => {
      errValid = err;
    });
    assert.equal(errValid, undefined);
    assert.equal(req.user.role, 'Admin');

    // Deactivated user -> 401
    models.User.findById = () => ({
      select: async () => ({ _id: userId, name: 'Arjun', role: 'Admin', isActive: false }),
    });
    let errInactive = null;
    await verifyJWT({ headers: { authorization: `Bearer ${token}` } }, {}, (err) => {
      errInactive = err;
    });
    assert.equal(errInactive.statusCode, 401);
  });

  it('errorHandler maps duplicate key 11000 to 409 Conflict', () => {
    const res = createMockRes();
    errorHandler(
      { code: 11000, keyValue: { eventId: 'evt_123' } },
      {},
      res,
      () => {}
    );
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /eventId/);
  });

  it('errorHandler hides raw error details on 500 in production and preserves them in development', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const origConsoleError = console.error;
    console.error = () => {};

    const rawInternalErr = new Error('Unexpected downstream failure: socket hang up');
    rawInternalErr.details = { upstream: 'internal-service' };

    try {
      process.env.NODE_ENV = 'production';
      const prodRes = createMockRes();
      errorHandler(rawInternalErr, {}, prodRes, () => {});
      assert.equal(prodRes.statusCode, 500);
      assert.equal(prodRes.body.success, false);
      assert.equal(prodRes.body.message, 'Internal server error');
      assert.equal(prodRes.body.details, undefined);
      assert.equal(prodRes.body.stack, undefined);

      process.env.NODE_ENV = 'development';
      const devRes = createMockRes();
      errorHandler(rawInternalErr, {}, devRes, () => {});
      assert.equal(devRes.statusCode, 500);
      assert.equal(devRes.body.success, false);
      assert.equal(devRes.body.message, 'Unexpected downstream failure: socket hang up');
      assert.deepEqual(devRes.body.details, { upstream: 'internal-service' });
    } finally {
      console.error = origConsoleError;
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('notFoundHandler produces 404 AppError', () => {
    let err = null;
    notFoundHandler({ method: 'GET', originalUrl: '/api/unknown' }, {}, (e) => {
      err = e;
    });
    assert.equal(err.statusCode, 404);
  });

  it('validateRequest formats express-validator errors into 400 AppError', async () => {
    const req = { body: { email: 'not-an-email' } };
    await body('email').isEmail().withMessage('Valid email required').run(req);

    let err = null;
    validateRequest(req, {}, (e) => {
      err = e;
    });
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 400);
    assert.equal(err.details[0].field, 'email');
  });
});

describe('Express App & Socket.IO Foundation', () => {
  it('GET /api/health returns 200 and standardized JSON payload; unknown route returns 404', async () => {
    const app = createApp();

    const healthRes = await invokeExpressApp(app, 'GET', '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json.success, true);
    assert.equal(healthRes.json.data.status, 'ok');
    assert.equal(healthRes.json.data.service, 'MarketPulse API');

    const notFoundRes = await invokeExpressApp(app, 'GET', '/api/does-not-exist');
    assert.equal(notFoundRes.status, 404);
    assert.equal(notFoundRes.json.success, false);
  });

  it('initSocket initializes Socket.IO instance retrievable via getIO()', () => {
    const httpServer = http.createServer();
    const io = initSocket(httpServer);
    assert.equal(getIO(), io);
    io.close();
  });
});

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

describe('Company Service Query & Soft Delete Logic', () => {
  it('builds search, filter, sort, and pagination query options', () => {
    const opts = companyService.buildCompanyQueryOptions({
      search: 'Zaveri (Pvt)',
      industry: 'Retail Jewellery',
      location: 'Mumbai',
      companySize: '51-200',
      status: 'Prospect',
      sortBy: 'intentScore',
      sortOrder: 'desc',
      page: '2',
      limit: '5',
    });

    assert.equal(opts.filter.isArchived, false);
    assert.deepEqual(opts.filter.name, { $regex: 'Zaveri \\(Pvt\\)', $options: 'i' });
    assert.deepEqual(opts.filter.industry, { $regex: '^Retail Jewellery$', $options: 'i' });
    assert.deepEqual(opts.filter.$or, [
      { city: { $regex: 'Mumbai', $options: 'i' } },
      { state: { $regex: 'Mumbai', $options: 'i' } },
    ]);
    assert.equal(opts.filter.companySize, '51-200');
    assert.equal(opts.filter.status, 'Prospect');
    assert.deepEqual(opts.sort, { intentScore: -1, _id: -1 });
    assert.equal(opts.page, 2);
    assert.equal(opts.limit, 5);
    assert.equal(opts.skip, 5);
  });

  it('listCompanies returns companies with total and totalPages', async () => {
    const origFind = models.Company.find;
    const origCount = models.Company.countDocuments;

    models.Company.find = () => ({
      sort: () => ({
        skip: () => ({
          limit: () => ({
            populate: async () => [{ name: 'Zaveri Jewels', domain: 'zaverijewels.in' }],
          }),
        }),
      }),
    });
    models.Company.countDocuments = async () => 11;

    try {
      await withReadyState(1, async () => {
        const result = await companyService.listCompanies({ page: 1, limit: 5 });
        assert.equal(result.companies.length, 1);
        assert.equal(result.total, 11);
        assert.equal(result.totalPages, 3);
        assert.equal(result.page, 1);
        assert.equal(result.limit, 5);
      });
    } finally {
      models.Company.find = origFind;
      models.Company.countDocuments = origCount;
    }
  });

  it('archiveCompany soft-deletes by setting isArchived=true', async () => {
    const origUpdate = models.Company.findByIdAndUpdate;
    let capturedArgs = null;
    models.Company.findByIdAndUpdate = async (id, update, options) => {
      capturedArgs = { id, update, options };
      return { _id: id, isArchived: true };
    };

    try {
      await withReadyState(1, async () => {
        const res = await companyService.archiveCompany('507f1f77bcf86cd799439011');
        assert.equal(res.isArchived, true);
        assert.deepEqual(capturedArgs.update, { isArchived: true });
      });
    } finally {
      models.Company.findByIdAndUpdate = origUpdate;
    }
  });

  it('fails fast with 503 when mongoose.connection.readyState is not 1', async () => {
    const origFind = models.Company.find;
    let dbQueried = false;
    models.Company.find = () => {
      dbQueried = true;
      throw new Error('Should not query DB when disconnected');
    };

    try {
      await withReadyState(0, async () => {
        for (const call of [
          () => companyService.listCompanies({}),
          () => companyService.getCompanyById('507f1f77bcf86cd799439011'),
          () => companyService.createCompany({ name: 'Test', domain: 'test.in' }),
          () => companyService.updateCompany('507f1f77bcf86cd799439011', { name: 'Test' }),
          () => companyService.archiveCompany('507f1f77bcf86cd799439011'),
        ]) {
          await assert.rejects(call, (err) => {
            assert.equal(err.statusCode, 503);
            assert.equal(err.message, 'Database unavailable, try again');
            return true;
          });
        }
        assert.equal(dbQueried, false);
      });
    } finally {
      models.Company.find = origFind;
    }
  });

  it('createCompany propagates DB query errors from findOne instead of skipping duplicate check', async () => {
    const origFindOne = models.Company.findOne;
    const origCreate = models.Company.create;
    let createCalled = false;

    models.Company.findOne = () => ({
      select: async () => {
        throw new Error('Read timeout during duplicate check');
      },
    });
    models.Company.create = async () => {
      createCalled = true;
      return {};
    };

    try {
      await withReadyState(1, async () => {
        await assert.rejects(
          () => companyService.createCompany({ name: 'Zaveri', domain: 'zaveri.in' }),
          /Read timeout during duplicate check/
        );
        assert.equal(createCalled, false);
      });
    } finally {
      models.Company.findOne = origFindOne;
      models.Company.create = origCreate;
    }
  });
});

describe('Environment & DB Guardrails (Offline)', () => {
  it('connectDB fails loudly when MONGO_URI is missing', async () => {
    await assert.rejects(() => connectDB(''), /Missing required environment variable: MONGO_URI/);
  });

  it('ensureCompanyDomainIndex reports index presence and survives index creation failure', async () => {
    const origCreateIndexes = models.Company.createIndexes;
    const origIndexes = models.Company.collection.indexes;
    const origConsoleLog = console.log;
    const origConsoleError = console.error;
    const logs = [];
    const errors = [];

    console.log = (msg) => logs.push(msg);
    console.error = (msg) => errors.push(msg);

    try {
      models.Company.createIndexes = async () => {};
      models.Company.collection.indexes = async () => [
        { key: { _id: 1 } },
        { key: { domain: 1 }, unique: true },
      ];
      const ok = await ensureCompanyDomainIndex();
      assert.equal(ok, true);
      assert.ok(logs.some((line) => line.includes('companies.domain unique index exists: true')));

      models.Company.createIndexes = async () => {
        throw new Error('E11000 duplicate key error building index');
      };
      const failed = await ensureCompanyDomainIndex();
      assert.equal(failed, false);
      assert.ok(
        errors.some((line) => line.includes('Failed to ensure companies.domain unique index'))
      );
    } finally {
      models.Company.createIndexes = origCreateIndexes;
      models.Company.collection.indexes = origIndexes;
      console.log = origConsoleLog;
      console.error = origConsoleError;
    }
  });

  it('errorHandler logs name, code, and redacted message on 500 server-side', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const origConsoleError = console.error;
    const logged = [];
    console.error = (msg) => logged.push(msg);

    const driverErr = new Error(
      'connection failed to mongodb+srv://user:supersecret@cluster.example.net/db'
    );
    driverErr.name = 'MongoServerSelectionError';
    driverErr.code = 'ESOCKET';

    try {
      process.env.NODE_ENV = 'development';
      const res = createMockRes();
      errorHandler(driverErr, {}, res, () => {});
      assert.equal(res.statusCode, 500);
      assert.equal(logged.length, 1);
      assert.match(logged[0], /name=MongoServerSelectionError/);
      assert.match(logged[0], /code=ESOCKET/);
      assert.match(logged[0], /mongodb:\/\/\[REDACTED\]/);
      assert.ok(!logged[0].includes('supersecret'));
    } finally {
      console.error = origConsoleError;
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});
