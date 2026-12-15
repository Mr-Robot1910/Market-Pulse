process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_key_for_marketpulse';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const bcrypt = require('bcryptjs');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const createApp = require('../app');
const env = require('../config/env');
const models = require('../models');
const authService = require('../services/auth.service');
const companyService = require('../services/company.service');
const userService = require('../services/user.service');
const { verifyJWT } = require('../middleware/auth.middleware');
const { createAuthRateLimiter } = require('../middleware/rateLimit.middleware');
const { errorHandler } = require('../middleware/error.middleware');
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

describe('Auth Service (Offline)', () => {
  const origFindOne = models.User.findOne;
  const origCreate = models.User.create;
  const origFindById = models.User.findById;
  const origFindByIdAndUpdate = models.User.findByIdAndUpdate;

  beforeEach(() => {
    models.User.findOne = origFindOne;
    models.User.create = origCreate;
    models.User.findById = origFindById;
    models.User.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  afterEach(() => {
    models.User.findOne = origFindOne;
    models.User.create = origCreate;
    models.User.findById = origFindById;
    models.User.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  it('registerUser hashes password, enforces SalesRep default role, strips passwordHash, and returns token', async () => {
    let createdPayload = null;
    models.User.findOne = () => ({ select: async () => null });
    models.User.create = async (doc) => {
      createdPayload = doc;
      return new models.User({
        _id: new mongoose.Types.ObjectId(),
        name: doc.name,
        email: doc.email,
        passwordHash: doc.passwordHash,
        role: doc.role,
        phone: doc.phone,
      });
    };

    await withReadyState(1, async () => {
      const result = await authService.registerUser({
        name: 'Priya Sharma',
        email: 'Priya@MarketPulse.in',
        password: 'Password@123',
        role: 'Admin', // must be ignored
        phone: '+91 9876543210',
      });

      assert.equal(createdPayload.email, 'priya@marketpulse.in');
      assert.equal(createdPayload.role, ROLES.SALES_REP);
      assert.notEqual(createdPayload.passwordHash, 'Password@123');
      assert.ok(await bcrypt.compare('Password@123', createdPayload.passwordHash));

      assert.equal(result.user.passwordHash, undefined);
      assert.equal(result.user.role, ROLES.SALES_REP);
      assert.ok(result.token);

      const decoded = jwt.verify(result.token, env.JWT_SECRET);
      assert.equal(decoded.role, ROLES.SALES_REP);
      assert.ok(decoded.exp > decoded.iat);
    });
  });

  it('registerUser throws 409 for duplicate email', async () => {
    models.User.findOne = () => ({
      select: async () => ({ _id: new mongoose.Types.ObjectId() }),
    });

    await withReadyState(1, async () => {
      await assert.rejects(
        () =>
          authService.registerUser({
            name: 'Priya Sharma',
            email: 'priya@marketpulse.in',
            password: 'Password@123',
          }),
        (err) => err.statusCode === 409
      );
    });
  });

  it('loginUser returns identical generic 401 message for wrong email and wrong password', async () => {
    const passwordHash = await bcrypt.hash('CorrectPass@123', 6);
    const userId = new mongoose.Types.ObjectId();

    let wrongEmailMsg = null;
    models.User.findOne = () => ({ select: async () => null });
    await withReadyState(1, async () => {
      await assert.rejects(
        () => authService.loginUser({ email: 'nobody@marketpulse.in', password: 'CorrectPass@123' }),
        (err) => {
          wrongEmailMsg = err.message;
          return err.statusCode === 401;
        }
      );
    });

    let wrongPasswordMsg = null;
    models.User.findOne = () => ({
      select: async () =>
        new models.User({
          _id: userId,
          name: 'Priya',
          email: 'priya@marketpulse.in',
          passwordHash,
          role: ROLES.SALES_REP,
          isActive: true,
        }),
    });
    await withReadyState(1, async () => {
      await assert.rejects(
        () => authService.loginUser({ email: 'priya@marketpulse.in', password: 'WrongPassword' }),
        (err) => {
          wrongPasswordMsg = err.message;
          return err.statusCode === 401;
        }
      );
    });

    assert.equal(wrongEmailMsg, wrongPasswordMsg);
    assert.equal(wrongEmailMsg, 'Invalid email or password');
  });

  it('loginUser returns token and sanitized user on valid credentials', async () => {
    const passwordHash = await bcrypt.hash('CorrectPass@123', 6);
    const userId = new mongoose.Types.ObjectId();

    models.User.findOne = () => ({
      select: async () =>
        new models.User({
          _id: userId,
          name: 'Arjun Kapoor',
          email: 'arjun@marketpulse.in',
          passwordHash,
          role: ROLES.ADMIN,
          isActive: true,
        }),
    });

    await withReadyState(1, async () => {
      const result = await authService.loginUser({
        email: 'arjun@marketpulse.in',
        password: 'CorrectPass@123',
      });
      assert.equal(result.user.passwordHash, undefined);
      assert.equal(result.user.role, ROLES.ADMIN);
      assert.ok(result.token);
      const decoded = jwt.verify(result.token, env.JWT_SECRET);
      assert.equal(decoded.id, userId.toString());
    });
  });

  it('updateOwnProfile ignores role changes and only updates name/phone', async () => {
    const userId = new mongoose.Types.ObjectId();
    let capturedUpdate = null;

    models.User.findByIdAndUpdate = (_id, updates) => {
      capturedUpdate = updates;
      return {
        select: async () => ({
          _id: userId,
          name: updates.name,
          email: 'priya@marketpulse.in',
          role: ROLES.SALES_REP,
          phone: updates.phone,
        }),
      };
    };

    await withReadyState(1, async () => {
      const updated = await authService.updateOwnProfile(userId, {
        name: 'Priya Updated',
        phone: '9999999999',
        role: 'Admin',
        isActive: false,
      });

      assert.deepEqual(capturedUpdate, { name: 'Priya Updated', phone: '9999999999' });
      assert.equal(capturedUpdate.role, undefined);
      assert.equal(updated.role, ROLES.SALES_REP);
    });
  });

  it('changePassword throws 400 when currentPassword is wrong and updates hash when valid', async () => {
    const userId = new mongoose.Types.ObjectId();
    const oldHash = await bcrypt.hash('OldPass@123', 6);
    let saved = false;

    const fakeUser = {
      _id: userId,
      passwordHash: oldHash,
      save: async () => {
        saved = true;
      },
    };

    models.User.findById = () => ({ select: async () => fakeUser });

    await withReadyState(1, async () => {
      await assert.rejects(
        () =>
          authService.changePassword(userId, {
            currentPassword: 'WrongCurrentPassword',
            newPassword: 'NewPassword@123',
          }),
        (err) => err.statusCode === 400
      );
      assert.equal(saved, false);

      await authService.changePassword(userId, {
        currentPassword: 'OldPass@123',
        newPassword: 'NewPassword@123',
      });
      assert.equal(saved, true);
      assert.ok(await bcrypt.compare('NewPassword@123', fakeUser.passwordHash));
    });
  });
});

describe('Auth Middleware Edge Cases (Offline)', () => {
  it('verifyJWT rejects malformed and expired tokens with 401', async () => {
    let errMalformed = null;
    await verifyJWT({ headers: { authorization: 'Bearer not.a.jwt' } }, {}, (e) => {
      errMalformed = e;
    });
    assert.equal(errMalformed.statusCode, 401);

    const expiredToken = jwt.sign(
      { id: new mongoose.Types.ObjectId().toString(), role: ROLES.SALES_REP },
      env.JWT_SECRET,
      { expiresIn: -10 }
    );
    let errExpired = null;
    await verifyJWT({ headers: { authorization: `Bearer ${expiredToken}` } }, {}, (e) => {
      errExpired = e;
    });
    assert.equal(errExpired.statusCode, 401);

    const badIdToken = jwt.sign({ id: 'invalid-object-id', role: ROLES.ADMIN }, env.JWT_SECRET, {
      expiresIn: '1h',
    });
    let errBadId = null;
    await verifyJWT({ headers: { authorization: `Bearer ${badIdToken}` } }, {}, (e) => {
      errBadId = e;
    });
    assert.equal(errBadId.statusCode, 401);
  });
});

describe('HTTP Routes, RBAC, Rate Limiting, Helmet & CORS (Offline)', () => {
  const origFindById = models.User.findById;
  const origCompanyFind = models.Company.find;
  const origCompanyCount = models.Company.countDocuments;
  const origCompanyFindById = models.Company.findById;

  afterEach(() => {
    models.User.findById = origFindById;
    models.Company.find = origCompanyFind;
    models.Company.countDocuments = origCompanyCount;
    models.Company.findById = origCompanyFindById;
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

  it('applies helmet security headers and CORS origin from CLIENT_URL', async () => {
    const app = createApp();
    const res = await invokeExpressApp(app, 'GET', '/api/health', {
      headers: { origin: env.CLIENT_URL },
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['access-control-allow-origin'], env.CLIENT_URL);
  });

  it('POST /api/auth/logout returns 200', async () => {
    const app = createApp();
    const res = await invokeExpressApp(app, 'POST', '/api/auth/logout');
    assert.equal(res.status, 200);
    assert.equal(res.json.success, true);
  });

  it('GET /api/auth/me requires JWT and returns user without passwordHash', async () => {
    const app = createApp();
    const unauth = await invokeExpressApp(app, 'GET', '/api/auth/me');
    assert.equal(unauth.status, 401);

    const { token } = mockAuthUser(ROLES.MARKETING_MANAGER);
    const res = await invokeExpressApp(app, 'GET', '/api/auth/me', {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.role, ROLES.MARKETING_MANAGER);
    assert.equal(res.json.data.passwordHash, undefined);
  });

  it('Admin-only /api/users routes reject non-Admin with 403 and validate role enum', async () => {
    const app = createApp();

    const { token: repToken } = mockAuthUser(ROLES.SALES_REP);
    const forbiddenUsers = await invokeExpressApp(app, 'GET', '/api/users', {
      headers: { authorization: `Bearer ${repToken}` },
    });
    assert.equal(forbiddenUsers.status, 403);

    const { token: adminToken } = mockAuthUser(ROLES.ADMIN);
    const targetId = new mongoose.Types.ObjectId().toString();
    const invalidRole = await invokeExpressApp(app, 'PATCH', `/api/users/${targetId}/role`, {
      headers: { authorization: `Bearer ${adminToken}` },
      body: { role: 'SuperAdmin' },
    });
    assert.equal(invalidRole.status, 400);

    await withReadyState(1, async () => {
      await assert.rejects(
        () => userService.updateUserRole(targetId, 'InvalidRole'),
        (err) => err.statusCode === 400
      );
    });
  });

  it('Company routes enforce JWT and role-based read/write permissions', async () => {
    const app = createApp();

    const unauthList = await invokeExpressApp(app, 'GET', '/api/companies');
    assert.equal(unauthList.status, 401);

    const { token: mktToken } = mockAuthUser(ROLES.MARKETING_MANAGER);
    const mktWrite = await invokeExpressApp(app, 'POST', '/api/companies', {
      headers: { authorization: `Bearer ${mktToken}` },
      body: { name: 'Test Jewels', domain: 'testjewels.in' },
    });
    assert.equal(mktWrite.status, 403);

    const { token: repToken, id: repId } = mockAuthUser(ROLES.SALES_REP);
    const repWrite = await invokeExpressApp(app, 'POST', '/api/companies', {
      headers: { authorization: `Bearer ${repToken}` },
      body: { name: 'Test Jewels', domain: 'testjewels.in' },
    });
    assert.equal(repWrite.status, 403);

    // SalesRep read scopes listCompanies to assignedTo and blocks unassigned getCompanyById
    let capturedFilter = null;
    models.Company.find = (filter) => {
      capturedFilter = filter;
      return {
        sort: () => ({
          skip: () => ({
            limit: () => ({
              populate: async () => [],
            }),
          }),
        }),
      };
    };
    models.Company.countDocuments = async () => 0;

    await withReadyState(1, async () => {
      const repList = await invokeExpressApp(app, 'GET', '/api/companies', {
        headers: { authorization: `Bearer ${repToken}` },
      });
      assert.equal(repList.status, 200);
      assert.equal(capturedFilter.assignedTo.toString(), repId.toString());

      const otherRepId = new mongoose.Types.ObjectId();
      models.Company.findById = () => ({
        populate: () => ({
          populate: async () => ({
            _id: new mongoose.Types.ObjectId(),
            name: 'Unassigned Jewels',
            assignedTo: { _id: otherRepId, name: 'Other Rep' },
          }),
        }),
      });

      await assert.rejects(
        () => companyService.getCompanyById(new mongoose.Types.ObjectId().toString(), {
          _id: repId,
          role: ROLES.SALES_REP,
        }),
        (err) => err.statusCode === 403
      );
    });
  });

  it('authRateLimiter returns 429 after exceeding max attempts', async () => {
    const testApp = express();
    testApp.post('/limited', createAuthRateLimiter({ windowMs: 60000, max: 2 }), (_req, res) => {
      res.status(200).json({ success: true });
    });
    testApp.use(errorHandler);

    const first = await invokeExpressApp(testApp, 'POST', '/limited');
    const second = await invokeExpressApp(testApp, 'POST', '/limited');
    const third = await invokeExpressApp(testApp, 'POST', '/limited');

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(third.status, 429);
    assert.equal(third.json.success, false);
  });
});
