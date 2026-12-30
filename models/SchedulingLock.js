const mongoose = require("mongoose");

const schedulingLockSchema = new mongoose.Schema(
  {
    _id: { type: String },
    owner: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

module.exports =
  mongoose.models.SchedulingLock || mongoose.model("SchedulingLock", schedulingLockSchema);
