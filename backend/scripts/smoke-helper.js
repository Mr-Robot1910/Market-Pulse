const { connectDB, disconnectDB } = require('../config/db');
const { User, Company } = require('../models');
const { ROLE_LIST } = require('../utils/constants');

async function withRetry(fn, maxAttempts = 6) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '');
      const isTransient =
        msg.includes('SSL') ||
        msg.includes('PoolCleared') ||
        msg.includes('disconnected') ||
        msg.includes('ECONNRESET') ||
        err?.name === 'MongoNetworkError';
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  throw lastErr;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);

  if (!command) {
    console.error('Usage: node scripts/smoke-helper.js <set-role|cleanup> ...');
    process.exit(1);
  }

  await connectDB(undefined, { maxRetries: 6, retryDelayMs: 1500 });

  try {
    if (command === 'set-role') {
      const email = String(args[0] || '').trim().toLowerCase();
      const role = String(args[1] || '').trim();
      if (!email || !ROLE_LIST.includes(role)) {
        throw new Error(`Invalid email or role (${ROLE_LIST.join(', ')})`);
      }
      const res = await withRetry(() => User.updateOne({ email }, { $set: { role } }));
      if (res.matchedCount === 0) {
        throw new Error(`User not found: ${email}`);
      }
      console.log(`Updated role for ${email} -> ${role}`);
    } else if (command === 'cleanup') {
      const emails = [];
      const companyIds = [];
      for (const item of args) {
        if (item.startsWith('user:')) {
          emails.push(item.slice(5).trim().toLowerCase());
        } else if (item.startsWith('company:')) {
          companyIds.push(item.slice(8).trim());
        }
      }
      if (companyIds.length > 0) {
        await withRetry(() => Company.deleteMany({ _id: { $in: companyIds } }));
      }
      if (emails.length > 0) {
        await withRetry(() => User.deleteMany({ email: { $in: emails } }));
      }
      console.log(`Cleaned up ${emails.length} user(s) and ${companyIds.length} company(s)`);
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
