const mongoose = require('mongoose');
const {
  COMPANY_SIZES,
  COMPANY_STATUSES,
  INTENT_LEVELS,
  INTENT_LEVEL_LIST,
} = require('../utils/constants');

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      maxlength: [150, 'Company name cannot exceed 150 characters'],
    },
    domain: {
      type: String,
      required: [true, 'Company domain is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    industry: {
      type: String,
      trim: true,
      default: 'Jewellery & Gems',
    },
    companySize: {
      type: String,
      enum: {
        values: COMPANY_SIZES,
        message: 'Invalid company size range',
      },
      default: '11-50',
    },
    status: {
      type: String,
      enum: {
        values: COMPANY_STATUSES,
        message: 'Status must be Prospect, Customer, or Inactive',
      },
      default: 'Prospect',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    website: {
      type: String,
      trim: true,
      default: '',
    },
    annualRevenue: {
      type: Number,
      min: [0, 'Annual revenue cannot be negative'],
      default: 0,
    },
    intentScore: {
      type: Number,
      min: [0, 'Intent score cannot be below 0'],
      max: [100, 'Intent score cannot exceed 100'],
      default: 0,
    },
    intentLevel: {
      type: String,
      enum: {
        values: INTENT_LEVEL_LIST,
        message: 'Intent level must be Low, Medium, or High',
      },
      default: INTENT_LEVELS.LOW,
    },
    scoreBreakdown: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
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
    autoIndex: true,
  }
);

companySchema.index({ isArchived: 1, intentScore: -1 });
companySchema.index({ status: 1, intentLevel: 1 });
companySchema.index({ assignedTo: 1 });

module.exports = mongoose.model('Company', companySchema);
