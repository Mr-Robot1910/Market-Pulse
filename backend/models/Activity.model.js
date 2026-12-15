const mongoose = require('mongoose');
const { EVENT_TYPES } = require('../utils/constants');

const activitySchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: [true, 'Unique eventId is required for idempotent ingestion'],
      unique: true,
      trim: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
    },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    eventType: {
      type: String,
      required: [true, 'Event type is required'],
      enum: {
        values: EVENT_TYPES,
        message: 'Invalid activity event type',
      },
      trim: true,
    },
    pageUrl: {
      type: String,
      trim: true,
      default: '',
    },
    sessionId: {
      type: String,
      trim: true,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    points: {
      type: Number,
      min: [0, 'Activity points cannot be negative'],
      default: 0,
    },
    occurredAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

activitySchema.index({ companyId: 1, occurredAt: -1 });
activitySchema.index({ eventType: 1, occurredAt: -1 });

module.exports = mongoose.model('Activity', activitySchema);
