const { connectDB, disconnectDB } = require('../config/db');
const { User, Company, Contact, Lead, Activity, Notification } = require('../models');
const { ROLE_LIST } = require('../utils/constants');

function isNetworkOrTlsError(err) {
  const msg = String(err?.message || '');
  return (
    msg.includes('SSL') ||
    msg.includes('TLS') ||
    msg.includes('PoolCleared') ||
    msg.includes('disconnected') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    err?.name === 'MongoNetworkError' ||
    err?.name === 'MongoServerSelectionError'
  );
}

/**
 * Retry strictly on transient MongoDB network/TLS errors during helper
 * connection/session execution (never on validation/business/HTTP errors).
 */
async function runWithNetworkTlsRetry(fn, maxAttempts = 6, retryDelayMs = 1500) {
  let retriesUsed = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await fn(() => retriesUsed);
      return { result, retriesUsed };
    } catch (err) {
      if (!isNetworkOrTlsError(err) || attempt === maxAttempts) {
        throw err;
      }
      retriesUsed += 1;
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  return { result: null, retriesUsed };
}

async function main() {
  const [command, ...args] = process.argv.slice(2);

  if (!command) {
    console.error(
      'Usage: node scripts/smoke-helper.js <set-role|set-roles|check-lead-notifications|cleanup> ...'
    );
    process.exit(1);
  }

  let totalRetries = 0;
  const connRes = await runWithNetworkTlsRetry(
    () => connectDB(undefined, { maxRetries: 1, retryDelayMs: 0 }),
    6,
    1500
  );
  totalRetries += connRes.retriesUsed;

  const execOp = async (fn) => {
    const opRes = await runWithNetworkTlsRetry(fn, 6, 1500);
    totalRetries += opRes.retriesUsed;
    return opRes.result;
  };

  try {
    if (command === 'set-role') {
      const email = String(args[0] || '').trim().toLowerCase();
      const role = String(args[1] || '').trim();
      if (!email || !ROLE_LIST.includes(role)) {
        throw new Error(`Invalid email or role (${ROLE_LIST.join(', ')})`);
      }
      const res = await execOp(() => User.updateOne({ email }, { $set: { role } }));
      if (res.matchedCount === 0) {
        throw new Error(`User not found: ${email}`);
      }
      console.log(`Updated role for ${email} -> ${role} (retriesUsed=${totalRetries})`);
    } else if (command === 'set-roles') {
      for (const pair of args) {
        const sepIdx = pair.lastIndexOf(':');
        if (sepIdx <= 0) {
          throw new Error(`Invalid email:role pair: ${pair}`);
        }
        const email = pair.slice(0, sepIdx).trim().toLowerCase();
        const role = pair.slice(sepIdx + 1).trim();
        if (!ROLE_LIST.includes(role)) {
          throw new Error(`Invalid role (${ROLE_LIST.join(', ')})`);
        }
        const res = await execOp(() => User.updateOne({ email }, { $set: { role } }));
        if (res.matchedCount === 0) {
          throw new Error(`User not found: ${email}`);
        }
        console.log(`Updated role for ${email} -> ${role}`);
      }
      console.log(`retriesUsed=${totalRetries}`);
    } else if (command === 'check-lead-notifications') {
      const leadId = String(args[0] || '').trim();
      if (!leadId) {
        throw new Error('leadId is required');
      }
      const docs = await execOp(() =>
        Notification.find({
          relatedEntityType: 'Lead',
          relatedEntityId: leadId,
        }).select('type message userId')
      );
      const hasAssigned = docs.some((d) => d.type === 'lead_assigned');
      const hasStatusChange = docs.some(
        (d) => d.type === 'system' && /status changed/i.test(d.message)
      );
      console.log(
        `count=${docs.length};hasAssigned=${hasAssigned};hasStatusChange=${hasStatusChange};retriesUsed=${totalRetries}`
      );
    } else if (command === 'check-intent-notifications') {
      const companyId = String(args[0] || '').trim();
      if (!companyId) {
        throw new Error('companyId is required');
      }
      const docs = await execOp(() =>
        Notification.find({
          relatedEntityType: 'Company',
          relatedEntityId: companyId,
          type: 'intent_spike',
        }).select('type message userId')
      );
      console.log(`count=${docs.length};retriesUsed=${totalRetries}`);
    } else if (command === 'cleanup') {
      const emails = [];
      const companyIds = [];
      const contactIds = [];
      const leadIds = [];
      for (const item of args) {
        if (item.startsWith('user:')) {
          emails.push(item.slice(5).trim().toLowerCase());
        } else if (item.startsWith('company:')) {
          companyIds.push(item.slice(8).trim());
        } else if (item.startsWith('contact:')) {
          contactIds.push(item.slice(8).trim());
        } else if (item.startsWith('lead:')) {
          leadIds.push(item.slice(5).trim());
        }
      }
      if (leadIds.length > 0) {
        await execOp(() =>
          Notification.deleteMany({
            relatedEntityType: 'Lead',
            relatedEntityId: { $in: leadIds },
          })
        );
        await execOp(() => Lead.deleteMany({ _id: { $in: leadIds } }));
      }
      if (contactIds.length > 0) {
        await execOp(() => Contact.deleteMany({ _id: { $in: contactIds } }));
      }
      if (companyIds.length > 0) {
        await execOp(() =>
          Notification.deleteMany({
            relatedEntityType: 'Company',
            relatedEntityId: { $in: companyIds },
          })
        );
        await execOp(() => Activity.deleteMany({ companyId: { $in: companyIds } }));
        await execOp(() => Lead.deleteMany({ companyId: { $in: companyIds } }));
        await execOp(() => Contact.deleteMany({ companyId: { $in: companyIds } }));
        await execOp(() => Company.deleteMany({ _id: { $in: companyIds } }));
      }
      if (emails.length > 0) {
        const users = await execOp(() => User.find({ email: { $in: emails } }).select('_id'));
        const userIds = users.map((u) => u._id);
        if (userIds.length > 0) {
          await execOp(() => Notification.deleteMany({ userId: { $in: userIds } }));
        }
        await execOp(() => User.deleteMany({ email: { $in: emails } }));
      }
      console.log(
        `Cleaned up ${emails.length} user(s), ${companyIds.length} company(s), ${contactIds.length} contact(s), and ${leadIds.length} lead(s) (retriesUsed=${totalRetries})`
      );
    } else {
      throw new Error(`Unknown command: ${command}`);
    }
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
