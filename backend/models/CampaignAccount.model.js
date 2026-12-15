const mongoose = require('mongoose');
const { CAMPAIGN_ACCOUNT_STATUSES } = require('../utils/constants');

const campaignAccountSchema = new mongoose.Schema(
  {
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Campaign',
      required: [true, 'Campaign reference is required'],
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
    },
    status: {
      type: String,
      enum: {
        values: CAMPAIGN_ACCOUNT_STATUSES,
        message: 'Invalid campaign account status',
      },
      default: 'Targeted',
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
    lastEngagementAt: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: false,
  }
);

campaignAccountSchema.index({ campaignId: 1, companyId: 1 }, { unique: true });
campaignAccountSchema.index({ companyId: 1 });

module.exports = mongoose.model('CampaignAccount', campaignAccountSchema);
