const { Schema, model } = require('mongoose');

const HTTP_METHODS = ['GET', 'HEAD', 'POST'];
const CHECK_INTERVALS = [1, 5, 15]; // minutes
const MONITOR_STATUSES = ['up', 'down', 'unknown'];

const monitorSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    url: { type: String, required: true, trim: true, maxlength: 2048 },
    method: { type: String, enum: HTTP_METHODS, default: 'GET' },
    intervalMinutes: { type: Number, enum: CHECK_INTERVALS, default: 5 },
    expectedStatus: { type: Number, min: 100, max: 599, default: 200 },
    timeoutMs: { type: Number, min: 1000, max: 30000, default: 10000 },
    isActive: { type: Boolean, default: true },

    // Cached results of the latest check, so lists and the dashboard need no extra queries.
    lastStatus: { type: String, enum: MONITOR_STATUSES, default: 'unknown' },
    lastCheckedAt: { type: Date, default: null },
    lastResponseTimeMs: { type: Number, default: null },
    consecutiveFailures: { type: Number, default: 0, min: 0 },

    // When the scheduler should check this monitor next. New monitors are due immediately.
    nextCheckAt: { type: Date, default: () => new Date() },
  },
  {
    timestamps: true,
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

// "My monitors, newest first" (the monitor list page).
monitorSchema.index({ user: 1, createdAt: -1 });
// "Which active monitors are due?" (the scheduler, every minute).
monitorSchema.index({ isActive: 1, nextCheckAt: 1 });

const Monitor = model('Monitor', monitorSchema);

module.exports = Monitor;
module.exports.HTTP_METHODS = HTTP_METHODS;
module.exports.CHECK_INTERVALS = CHECK_INTERVALS;
