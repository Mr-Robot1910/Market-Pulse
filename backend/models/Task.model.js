const mongoose = require('mongoose');
const { TASK_PRIORITIES, TASK_STATUSES } = require('../utils/constants');

const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      maxlength: [160, 'Task title cannot exceed 160 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Task assignee is required'],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    relatedCompany: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    relatedLead: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
    },
    priority: {
      type: String,
      enum: {
        values: TASK_PRIORITIES,
        message: 'Priority must be Low, Medium, or High',
      },
      default: 'Medium',
    },
    dueDate: {
      type: Date,
      required: [true, 'Task dueDate is required'],
    },
    status: {
      type: String,
      enum: {
        values: TASK_STATUSES,
        message: 'Invalid task status',
      },
      default: 'Pending',
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

taskSchema.pre('validate', function validateSingleRelation(next) {
  const hasCompany = Boolean(this.relatedCompany);
  const hasLead = Boolean(this.relatedLead);

  if (hasCompany === hasLead) {
    this.invalidate(
      'relatedCompany',
      'A task must link to exactly one of relatedCompany or relatedLead'
    );
  }

  if (this.status === 'Completed' && !this.completedAt) {
    this.completedAt = new Date();
  }

  next();
});

taskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });
taskSchema.index({ relatedCompany: 1 });
taskSchema.index({ relatedLead: 1 });

module.exports = mongoose.model('Task', taskSchema);
