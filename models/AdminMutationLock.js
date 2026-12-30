const mongoose = require("mongoose");

const mutationLockSchema = new mongoose.Schema(
  {
    _id: String,
    version: {
      type: Number,
      default: 0,
    },
  },
  {
    versionKey: false,
  }
);

module.exports =
  mongoose.models.AdminMutationLock ||
  mongoose.model("AdminMutationLock", mutationLockSchema);
