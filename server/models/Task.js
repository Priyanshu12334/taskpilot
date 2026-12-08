const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
  isDemo: { type: Boolean, default: false },
  isSeeded: { type: Boolean, default: false },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: 'User', // References our User model so each task is tied to the creator
  },
  assignedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  assignedAt: {
    type: Date,
  },
  title: {
    type: String,
    required: [true, 'Please add a task title'],
  },
  description: {
    type: String,
    // Description is optional
  },
  assignedTo: {
    type: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    }],
    default: [],
  },
  status: {
    type: String,
    enum: ['Pending', 'In Progress', 'Completed'],
    default: 'Pending',
  },
  dueDate: {
    type: Date,
  },
  activityLog: [
    {
      action: { type: String, required: true },
      user: { type: String, required: true },
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      assignedTo: {
        type: [{
          userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
          name: { type: String, required: true },
          profilePhotoUrl: { type: String, default: '' },
          role: { type: String },
          status: { type: String },
        }],
        default: undefined,
      },
      timestamp: { type: Date, default: Date.now },
    }
  ],
}, {
  timestamps: true,
});

module.exports = mongoose.model('Task', taskSchema);
