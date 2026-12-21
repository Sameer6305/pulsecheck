const { Schema, model } = require('mongoose');

const SEVEN_DAYS_IN_SECONDS = 7 * 24 * 60 * 60;

/** One HTTP probe of one monitor. Written by the scheduler or by "Check now". */
const checkSchema = new Schema(
  {
    monitor: { type: Schema.Types.ObjectId, ref: 'Monitor', required: true },
    status: { type: String, enum: ['up', 'down'], required: true },
    statusCode: { type: Number, default: null }, // null when no response arrived at all
    responseTimeMs: { type: Number, default: null },
    error: { type: String, default: null, maxlength: 500 },
    checkedAt: { type: Date, default: () => new Date() },
  },
  {
    toJSON: {
      versionKey: false,
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        return ret;
      },
    },
  },
);

// Chart and uptime queries: "checks for this monitor in the last N hours".
checkSchema.index({ monitor: 1, checkedAt: -1 });
// TTL index: MongoDB deletes each check automatically 7 days after checkedAt.
checkSchema.index({ checkedAt: 1 }, { expireAfterSeconds: SEVEN_DAYS_IN_SECONDS });

module.exports = model('Check', checkSchema);
module.exports.SEVEN_DAYS_IN_SECONDS = SEVEN_DAYS_IN_SECONDS;
