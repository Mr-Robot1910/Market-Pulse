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
const intentScoringService = require('../services/intentScoring.service');
const activityService = require('../services/activity.service');
const { EVENT_TYPES, EVENT_WEIGHTS, INTENT_LEVELS, ROLES } = require('../utils/constants');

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
      socket.end();

      let parsed = null;
      if (bodyText) {
        try {
          parsed = JSON.parse(bodyText);
        } catch {
          parsed = bodyText;
        }
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        json: parsed,
        text: bodyText,
      });
    };

    res.on('error', reject);
    app(req, res);

    if (payloadBuffer) {
      req.push(payloadBuffer);
    }
    req.push(null);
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

describe('Intent Scoring Engine & Activity Tracking (Offline)', () => {
  const origUserFindById = models.User.findById;
  const origUserFind = models.User.find;
  const origCompanyFindById = models.Company.findById;
  const origCompanyFindOne = models.Company.findOne;
  const origCompanyFind = models.Company.find;
  const origCompanyFindByIdAndUpdate = models.Company.findByIdAndUpdate;
  const origContactFindById = models.Contact.findById;
  const origContactFindOne = models.Contact.findOne;
  const origActivityFindOne = models.Activity.findOne;
  const origActivityFind = models.Activity.find;
  const origActivityCount = models.Activity.countDocuments;
  const origActivityCreate = models.Activity.create;
  const origNotifCreate = models.Notification.create;

  afterEach(() => {
    models.User.findById = origUserFindById;
    models.User.find = origUserFind;
    models.Company.findById = origCompanyFindById;
    models.Company.findOne = origCompanyFindOne;
    models.Company.find = origCompanyFind;
    models.Company.findByIdAndUpdate = origCompanyFindByIdAndUpdate;
    models.Contact.findById = origContactFindById;
    models.Contact.findOne = origContactFindOne;
    models.Activity.findOne = origActivityFindOne;
    models.Activity.find = origActivityFind;
    models.Activity.countDocuments = origActivityCount;
    models.Activity.create = origActivityCreate;
    models.Notification.create = origNotifCreate;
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

  it('enforces Activity eventType enum and ER-diagram schema fields on Activity & Company', () => {
    assert.deepEqual(EVENT_TYPES, [
      'HOMEPAGE_VISIT',
      'PRODUCT_VISIT',
      'PRICING_VISIT',
      'BROCHURE_DOWNLOAD',
      'CONTACT_SUBMIT',
      'REPEAT_VISIT',
    ]);
    assert.deepEqual(EVENT_WEIGHTS, {
      HOMEPAGE_VISIT: 5,
      PRODUCT_VISIT: 10,
      PRICING_VISIT: 20,
      BROCHURE_DOWNLOAD: 15,
      CONTACT_SUBMIT: 30,
      REPEAT_VISIT: 10,
    });

    const companyId = new mongoose.Types.ObjectId();
    const validActivity = new models.Activity({
      eventId: 'evt_schema_1',
      companyId,
      eventType: 'PRICING_VISIT',
      points: 20,
    });
    assert.equal(validActivity.validateSync(), undefined);

    const invalidActivity = new models.Activity({
      eventId: 'evt_schema_bad',
      companyId,
      eventType: 'INVALID_EVENT',
    });
    const validationErr = invalidActivity.validateSync();
    assert.ok(validationErr?.errors?.eventType);

    assert.ok(models.Company.schema.path('intentScore'));
    assert.ok(models.Company.schema.path('intentLevel'));
    assert.ok(models.Company.schema.path('scoreBreakdown'));
  });

  it('computes brief example (5+10+20+15+30 = 80, High) with recency decay off by default, capping at 100, and optional decay flag', () => {
    const now = new Date('2026-12-15T12:00:00Z');
    const daysAgo = (days) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    // Brief canonical example (with events at varying ages; default recency decay is OFF)
    const briefExample = intentScoringService.computeIntentFromActivities(
      [
        { eventType: 'HOMEPAGE_VISIT', occurredAt: daysAgo(1) }, // +5
        { eventType: 'PRODUCT_VISIT', occurredAt: daysAgo(10) }, // +10
        { eventType: 'PRICING_VISIT', occurredAt: daysAgo(20) }, // +20
        { eventType: 'BROCHURE_DOWNLOAD', occurredAt: daysAgo(45) }, // +15
        { eventType: 'CONTACT_SUBMIT', occurredAt: daysAgo(100) }, // +30
      ],
      { now }
    );

    assert.equal(briefExample.intentScore, 80);
    assert.equal(briefExample.intentLevel, INTENT_LEVELS.HIGH);
    assert.equal(briefExample.scoreBreakdown.recencyDecayApplied, false);
    assert.equal(briefExample.scoreBreakdown.totalEvents, 5);
    assert.equal(briefExample.scoreBreakdown.byEventType.CONTACT_SUBMIT.weightedPoints, 30);

    // Threshold boundaries: Low (0-39), Medium (40-69), High (70-100), cap 100
    const lowResult = intentScoringService.computeIntentFromActivities([
      { eventType: 'PRICING_VISIT' }, // 20
      { eventType: 'BROCHURE_DOWNLOAD' }, // 15 -> 35
    ]);
    assert.equal(lowResult.intentScore, 35);
    assert.equal(lowResult.intentLevel, INTENT_LEVELS.LOW);

    const mediumResult = intentScoringService.computeIntentFromActivities([
      { eventType: 'PRICING_VISIT' }, // 20
      { eventType: 'PRODUCT_VISIT' }, // 10
      { eventType: 'REPEAT_VISIT' }, // 10 -> 40
    ]);
    assert.equal(mediumResult.intentScore, 40);
    assert.equal(mediumResult.intentLevel, INTENT_LEVELS.MEDIUM);

    const cappedHigh = intentScoringService.computeIntentFromActivities([
      { eventType: 'CONTACT_SUBMIT' }, // 30
      { eventType: 'CONTACT_SUBMIT' }, // 30
      { eventType: 'CONTACT_SUBMIT' }, // 30
      { eventType: 'PRICING_VISIT' }, // 20 -> raw 110, capped 100
    ]);
    assert.equal(cappedHigh.scoreBreakdown.rawScore, 110);
    assert.equal(cappedHigh.intentScore, 100);
    assert.equal(cappedHigh.intentLevel, INTENT_LEVELS.HIGH);

    // Optional recency decay flag enabled explicitly
    const decayed = intentScoringService.computeIntentFromActivities(
      [
        { eventType: 'HOMEPAGE_VISIT', points: 5, occurredAt: daysAgo(1) }, // 5 * 1.0 = 5
        { eventType: 'PRICING_VISIT', points: 20, occurredAt: daysAgo(10) }, // 20 * 0.75 = 15
        { eventType: 'CONTACT_SUBMIT', points: 30, occurredAt: daysAgo(95) }, // expired = 0
      ],
      { now, applyRecencyDecay: true }
    );
    assert.equal(decayed.intentScore, 20);
    assert.equal(decayed.scoreBreakdown.recencyDecayApplied, true);
    assert.equal(decayed.scoreBreakdown.totalEvents, 2);
  });

  it('trackActivity resolves domain from visitor email, links matching Contact, and emits intent_spike notifications', async () => {
    const companyId = new mongoose.Types.ObjectId();
    const contactId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const managerId = new mongoose.Types.ObjectId();

    models.Company.findOne = () => ({
      select: async () => ({
        _id: companyId,
        name: 'Zaveri Jewels',
        domain: 'zaverijewels.in',
        isArchived: false,
        assignedTo: ownerId,
        intentScore: 25,
        intentLevel: 'Low',
      }),
    });
    models.Contact.findOne = () => ({
      select: async () => ({ _id: contactId }),
    });
    models.Activity.findOne = () => ({
      select: async () => null,
    });

    let createdActivity = null;
    models.Activity.create = async (doc) => {
      createdActivity = {
        _id: new mongoose.Types.ObjectId(),
        ...doc,
        populate: async () => {},
      };
      return createdActivity;
    };

    models.Company.findById = () => ({
      select: async () => ({
        _id: companyId,
        name: 'Zaveri Jewels',
        domain: 'zaverijewels.in',
        intentScore: 25,
        intentLevel: 'Low',
        assignedTo: ownerId,
      }),
    });

    models.Activity.find = () => ({
      sort: async () => [
        { eventType: 'HOMEPAGE_VISIT', points: 5 },
        { eventType: 'PRODUCT_VISIT', points: 10 },
        { eventType: 'PRICING_VISIT', points: 20 },
        { eventType: 'BROCHURE_DOWNLOAD', points: 15 },
        { eventType: 'CONTACT_SUBMIT', points: 30 },
      ],
    });

    models.Company.findByIdAndUpdate = async (_id, updates) => ({
      _id: companyId,
      name: 'Zaveri Jewels',
      domain: 'zaverijewels.in',
      ...updates,
    });

    models.User.find = () => ({
      select: async () => [{ _id: ownerId }, { _id: managerId }],
    });

    const notifications = [];
    models.Notification.create = async (doc) => {
      assert.equal(new models.Notification(doc).validateSync(), undefined);
      notifications.push(doc);
      return doc;
    };

    await withReadyState(1, async () => {
      const result = await activityService.trackActivity({
        eventId: 'evt_demo_001',
        eventType: 'CONTACT_SUBMIT',
        email: 'rajesh@zaverijewels.in',
        pageUrl: '/demo',
        sessionId: 'sess_1',
      });

      assert.equal(result.duplicate, false);
      assert.equal(String(createdActivity.contactId), String(contactId));
      assert.equal(result.companyIntent.intentScore, 80);
      assert.equal(result.companyIntent.intentLevel, 'High');
      assert.equal(result.companyIntent.spikeTriggered, true);
      assert.equal(notifications.length, 2);
      assert.equal(notifications[0].type, 'intent_spike');
      assert.equal(notifications[0].relatedEntityType, 'Company');
    });
  });

  it('returns 200 "duplicate ignored" for repeated eventId without reprocessing or rescoring, and rejects archived companies with 400', async () => {
    const companyId = new mongoose.Types.ObjectId();
    let createCalled = false;
    let rescoreCalled = false;

    models.Activity.findOne = () => ({
      select: async () => ({ _id: new mongoose.Types.ObjectId(), eventId: 'evt_dup_1' }),
    });
    models.Activity.create = async () => {
      createCalled = true;
      return {};
    };
    models.Company.findByIdAndUpdate = async () => {
      rescoreCalled = true;
      return {};
    };

    const app = createApp();
    await withReadyState(1, async () => {
      const dupRes = await invokeExpressApp(app, 'POST', '/api/activities', {
        headers: { origin: 'http://127.0.0.1:5500' },
        body: {
          eventId: 'evt_dup_1',
          domain: 'active.in',
          eventType: 'PRICING_VISIT',
        },
      });
      assert.equal(dupRes.status, 200);
      assert.equal(dupRes.json.success, true);
      assert.equal(dupRes.json.message, 'duplicate ignored');
      assert.equal(dupRes.json.data.duplicate, true);
      assert.equal(createCalled, false);
      assert.equal(rescoreCalled, false);
    });

    models.Activity.findOne = () => ({
      select: async () => null,
    });
    models.Company.findById = () => ({
      select: async () => ({
        _id: companyId,
        name: 'Archived Corp',
        domain: 'archived.in',
        isArchived: true,
      }),
    });

    await withReadyState(1, async () => {
      await assert.rejects(
        () =>
          activityService.trackActivity({
            eventId: 'evt_arch_1',
            companyId: companyId.toString(),
            eventType: 'HOMEPAGE_VISIT',
          }),
        (err) => err.statusCode === 400
      );
    });
  });

  it('exposes public POST /api/activities with CORS/validation, keeps GET routes authenticated with SalesRep scoping, and serves /demo-site', async () => {
    const app = createApp();

    // 1. CORS preflight for external demo-site origin on /api/activities
    const preflight = await invokeExpressApp(app, 'OPTIONS', '/api/activities', {
      headers: {
        origin: 'http://127.0.0.1:5500',
        'access-control-request-method': 'POST',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], 'http://127.0.0.1:5500');

    // 2. Invalid eventType on public POST /api/activities returns 400
    const badTrack = await invokeExpressApp(app, 'POST', '/api/activities', {
      headers: { origin: 'http://127.0.0.1:5500' },
      body: { eventId: 'evt_bad', domain: 'zaverijewels.in', eventType: 'invalid_event' },
    });
    assert.equal(badTrack.status, 400);

    // 3. Unauthenticated GET /api/activities returns 401
    const unauth = await invokeExpressApp(app, 'GET', '/api/activities');
    assert.equal(unauth.status, 401);

    // 4. SalesRep cannot view activities for unassigned company (403)
    const rep = mockAuthUser(ROLES.SALES_REP);
    const otherOwnerId = new mongoose.Types.ObjectId();
    const companyId = new mongoose.Types.ObjectId();
    models.Company.findById = () => ({
      select: async () => ({
        _id: companyId,
        name: 'Other Rep Jewels',
        domain: 'otherrep.in',
        assignedTo: otherOwnerId,
      }),
    });

    await withReadyState(1, async () => {
      const forbidden = await invokeExpressApp(
        app,
        'GET',
        `/api/activities/company/${companyId}`,
        { headers: { authorization: `Bearer ${rep.token}` } }
      );
      assert.equal(forbidden.status, 403);
    });

    // 5. GET /demo-site/ serves the simulated jewellery ERP marketing page
    const demoRes = await invokeExpressApp(app, 'GET', '/demo-site/');
    assert.equal(demoRes.status, 200);
    assert.match(demoRes.text, /SuvarnaERP/);
  });
});
