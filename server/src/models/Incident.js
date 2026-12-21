const { Schema, model } = require('mongoose');

const TIMELINE_TYPES = ['opened', 'acknowledged', 'note', 'resolved'];

const noteSchema = new Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    author: { type: String, required: true, maxlength: 60 }, // the user's name when the note was written
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const timelineEventSchema = new Schema(
  {
    type: { type: String, enum: TIMELINE_TYPES, required: true },
    message: { type: String, required: true, maxlength: 1000 },
    at: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

/** An outage: opened after repeated failed checks, resolved by the first successful one. */
const incidentSchema = new Schema(
  {
    monitor: { type: Schema.Types.ObjectId, ref: 'Monitor', required: true },
    // Copied from the monitor so "my incidents" is one indexed query, with no join on monitors.
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
    cause: { type: String, default: null, maxlength: 500 },
    startedAt: { type: Date, default: () => new Date() },
    resolvedAt: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    notes: { type: [noteSchema], default: [] },
    timeline: { type: [timelineEventSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        if (Array.isArray(ret.notes)) {
          ret.notes = ret.notes.map(({ _id, ...note }) => ({ id: String(_id), ...note }));
        }
        return ret;
      },
    },
  },
);

/** How long the outage lasted, or has lasted so far if it is still open. */
incidentSchema.virtual('durationMs').get(function durationMs() {
  const end = this.resolvedAt || new Date();
  return end.getTime() - this.startedAt.getTime();
});

// Incident list with an open/resolved filter, newest first.
incidentSchema.index({ user: 1, status: 1, startedAt: -1 });
// Incidents of one monitor (monitor detail page, cascade delete).
incidentSchema.index({ monitor: 1, startedAt: -1 });
// At most ONE open incident per monitor, enforced by the database even if two checks race.
incidentSchema.index(
  { monitor: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'open' },
    name: 'one_open_incident_per_monitor',
  },
);

module.exports = model('Incident', incidentSchema);
module.exports.TIMELINE_TYPES = TIMELINE_TYPES;
