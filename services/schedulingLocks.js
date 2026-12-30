const { randomUUID } = require("node:crypto");
const SchedulingLock = require("../models/SchedulingLock");

const LOCK_TTL_MS = 120000;

async function acquireLock(key, owner) {
  const deadline = Date.now() + 5000;

  while (Date.now() < deadline) {
    const now = new Date();
    try {
      const lock = await SchedulingLock.findOneAndUpdate(
        { _id: key, expiresAt: { $lte: now } },
        { $set: { owner, expiresAt: new Date(now.getTime() + LOCK_TTL_MS) } },
        { returnDocument: "after" }
      );
      if (lock) return;

      await SchedulingLock.create({
        _id: key,
        owner,
        expiresAt: new Date(now.getTime() + LOCK_TTL_MS),
      });
      return;
    } catch (error) {
      if (error.code !== 11000) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  const error = new Error("Schedule is being updated. Please retry.");
  error.statusCode = 409;
  throw error;
}

async function withSchedulingLocks(keys, operation) {
  const owner = randomUUID();
  const acquired = [];

  try {
    for (const key of [...new Set(keys)].sort()) {
      await acquireLock(key, owner);
      acquired.push(key);
    }
    return await operation();
  } finally {
    if (acquired.length) {
      await SchedulingLock.deleteMany({ _id: { $in: acquired }, owner });
    }
  }
}

module.exports = { withSchedulingLocks };
