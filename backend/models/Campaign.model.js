const mongoose = require('mongoose');
const { CAMPAIGN_CHANNELS, CAMPAIGN_STATUSES } = require('../utils/constants');

const campaignSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Campaign name is required'],
      trim: true,
      maxlength: [150, 'Campaign name cannot exceed 150 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    channel: {
      type: String,
      enum: {
        values: CAMPAIGN_CHANNELS,
        message: 'Invalid campaign channel',
      },
      required: [true, 'Campaign channel is required'],
    },
    status: {
      type: String,
      enum: {
        values: CAMPAIGN_STATUSES,
        message: 'Invalid campaign status',
      },
      default: 'Draft',
    },
    budget: {
      type: Number,
      min: [0, 'Budget cannot be negative'],
      default: 0,
    },
    minIntentScore: {
      type: Number,
      min: [0, 'Minimum intent score cannot be below 0'],
      max: [100, 'Minimum intent score cannot exceed 100'],
      default: 0,
    },
    startDate: {
      type: Date,
      default: null,
    },
    endDate: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

campaignSchema.pre('validate', function validateCampaignDates(next) {
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    this.invalidate('endDate', 'Campaign endDate cannot be earlier than startDate');
  }
  next();
});

campaignSchema.index({ status: 1, channel: 1 });

module.exports = mongoose.model('Campaign', campaignSchema);
