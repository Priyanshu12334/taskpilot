const userService = require('../services/userService');
const { syncChatSocketAccess } = require('../utils/chatAccess');
const User = require('../models/User');
const cloudinary = require('../config/cloudinary');
const { isDemoUser, getDemoDataFilter, getDemoUserFilter } = require('../utils/demoData');
const { cleanupStaleDemoSandbox, markDemoSandboxModified } = require('../services/demoSandbox');
const DEMO_PROFILE_LOCK_MESSAGE = 'Profile details and password cannot be modified in Live Demo Mode.';
const DEMO_USER_MANAGEMENT_LOCK_MESSAGE = 'User management changes are disabled in Demo Mode';

const rejectDemoUserManagement = async (req, res) => {
  if (isDemoUser(req.user)) {
    res.status(403).json({ message: DEMO_USER_MANAGEMENT_LOCK_MESSAGE });
    return true;
  }
  const target = await User.findById(req.params.id).select('email isDemo').lean();
  if (isDemoUser(target)) {
    res.status(403).json({ message: DEMO_USER_MANAGEMENT_LOCK_MESSAGE });
    return true;
  }
  return false;
};

const hasValidImageSignature = (file) => {
  const bytes = file.buffer;
  const mimeType = file.mimetype;
  if (mimeType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimeType === 'image/webp') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  return false;
};

const uploadToCloudinary = (buffer) => new Promise((resolve, reject) => {
  const stream = cloudinary.uploader.upload_stream({
    folder: 'taskpilot/profile-photos',
    resource_type: 'image',
    allowed_formats: ['jpg', 'png', 'webp'],
    timeout: 30000,
  }, (error, result) => error ? reject(error) : resolve(result));
  stream.end(buffer);
});

const deleteCloudinaryPhoto = async (publicId) => {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
  } catch (error) {
    console.error('[profile-photo] Previous Cloudinary image cleanup failed:', error.message);
  }
};

const demoSupportFilter = (user) => isDemoUser(user) ? { isDemo: true } : { isDemo: { $ne: true } };

// @desc    Upload or replace the authenticated user's profile photo
// @route   POST /api/user/profile-photo
// @access  Private
const uploadProfilePhoto = async (req, res) => {
  if (isDemoUser(req.user)) {
    return res.status(403).json({ message: DEMO_PROFILE_LOCK_MESSAGE });
  }
  if (!req.file) return res.status(400).json({ message: 'Choose an image to upload.' });
  if (!hasValidImageSignature(req.file)) {
    return res.status(400).json({ message: 'Upload a valid JPEG, PNG, or WebP image.' });
  }

  let uploadedPhoto;
  let operationStage = 'load_user';
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    operationStage = 'cloudinary_upload';
    uploadedPhoto = await uploadToCloudinary(req.file.buffer);
    if (!uploadedPhoto?.secure_url || !uploadedPhoto?.public_id) {
      throw new Error('Cloudinary returned an incomplete upload result.');
    }
    operationStage = 'mongodb_update';
    const previousPublicId = user.profilePhotoPublicId;
    user.profilePhotoUrl = uploadedPhoto.secure_url;
    user.profilePhotoPublicId = uploadedPhoto.public_id;
    await user.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('profilePhotoUpdated', {
        userId: user._id.toString(),
        name: user.name,
        profilePhotoUrl: user.profilePhotoUrl,
      });
    }

    if (previousPublicId && previousPublicId !== uploadedPhoto.public_id) {
      await deleteCloudinaryPhoto(previousPublicId);
    }

    return res.status(200).json({
      profilePhotoUrl: user.profilePhotoUrl,
    });
  } catch (error) {
    if (uploadedPhoto?.public_id) await deleteCloudinaryPhoto(uploadedPhoto.public_id);
    const providerError = error?.error || error;
    const providerStatus = Number(providerError.http_code || error.http_code) || null;
    const configuredSecrets = [
      process.env.CLOUDINARY_API_KEY,
      process.env.CLOUDINARY_API_SECRET,
    ].filter(Boolean);
    const providerMessage = String(providerError.message || error.message || 'Unknown error');
    const safeProviderMessage = configuredSecrets.reduce(
      (message, secret) => message.split(secret).join('[redacted]'),
      providerMessage
    );

    console.error('[profile-photo] Operation failed:', {
      stage: operationStage,
      provider: operationStage === 'cloudinary_upload' ? 'cloudinary' : undefined,
      http_code: providerStatus,
      code: providerError.code || undefined,
      message: safeProviderMessage,
      errorName: providerError.name || error.name || 'Error',
    });

    if (operationStage === 'cloudinary_upload') {
      const responseStatus = providerStatus === 403 ? 403 : 502;
      return res.status(responseStatus).json({
        message: `Cloudinary upload failed: ${safeProviderMessage}`,
        http_code: providerStatus,
        code: providerError.code || undefined,
        errorName: providerError.name || error.name || 'Error',
      });
    }
    return res.status(500).json({ message: 'The profile photo could not be saved. Please try again.' });
  }
};


// @desc    Update User Name and Email
// @route   PUT /api/user/update
// @access  Private
const updateProfile = async (req, res) => {
  try {
    if (isDemoUser(req.user)) {
      return res.status(403).json({ message: DEMO_PROFILE_LOCK_MESSAGE });
    }
    const user = await userService.findUserById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { name, email } = req.body;

    const updatedUser = await userService.updateUserProfile(user, name, email);

    // Provide back updated data (hiding password)
    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      role: updatedUser.role,
      canAccessChat: updatedUser.canAccessChat
    });

  } catch (error) {
    if (error.code === 11000) {
        return res.status(400).json({ message: 'Email is already in use by another account' });
    }
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update User Password
// @route   PUT /api/user/password
// @access  Private
const updatePassword = async (req, res) => {
  try {
    if (isDemoUser(req.user)) {
      return res.status(403).json({ message: DEMO_PROFILE_LOCK_MESSAGE });
    }

    const user = await userService.findUserById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { oldPassword, newPassword } = req.body;

    // Verify existing password
    if (!(await user.matchPassword(oldPassword))) {
      return res.status(400).json({ message: 'Incorrect old password' });
    }

    // Force constraints if any (e.g., min length)
    if (!newPassword || newPassword.length < 6) {
        return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }

    await userService.updateUserPassword(user, newPassword);

    res.json({ message: 'Password updated successfully' });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all users for admin management
// @route   GET /api/user/all
// @access  Admin
const getAllUsers = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    if (req.query.assignable === 'true' || req.query.role === 'member') {
      const users = await userService.getAssignableUsers(getDemoUserFilter(req.user));
      return res.json(users);
    }
    const users = await userService.getAllUsers(getDemoUserFilter(req.user));
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get assignable members for task assignment dropdown
// @route   GET /api/user/assignable
// @access  Private
const getAssignableUsers = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const users = await userService.getAssignableUsers(getDemoUserFilter(req.user));
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update user role (admin only)
// @route   PATCH /api/user/:id/role
// @access  Private/Admin
const updateUserRole = async (req, res) => {
  try {
    if (await rejectDemoUserManagement(req, res)) return;
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const { role } = req.body;

    if (!['Admin', 'Member', 'Pending'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role. Must be "Admin", "Member" or "Pending".' });
    }

    // Demo admins must remain able to reset the workspace and log back in.
    if (
      req.params.id === req.user._id.toString()
      && req.user.role?.toLowerCase() === 'admin'
      && role !== 'Admin'
    ) {
      return res.status(400).json({ message: 'You cannot remove your own admin role.' });
    }

    const updated = await userService.updateUserRole(req.params.id, role, getDemoUserFilter(req.user));

    if (!updated) {
      return res.status(404).json({ message: 'User not found.' });
    }

    await syncChatSocketAccess(req.app.get('io'), updated);
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);

    res.json({ 
      _id: updated._id, 
      name: updated.name, 
      email: updated.email, 
      role: updated.role, 
      canAccessChat: updated.canAccessChat,
      purpose: updated.purpose
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Submit a support / contact message
// @route   POST /api/support and /api/user/contact
// @access  Private
const submitContactMessage = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const { name, email, queryType, subject, message } = req.body;
    const senderName = (typeof name === 'string' && name.trim()) || req.user.name;
    const senderEmail = (typeof email === 'string' && email.trim()) || req.user.email;
    const safeSubject = typeof subject === 'string' ? subject.trim() : '';
    const safeMessage = typeof message === 'string' ? message.trim() : '';

    if (!senderName || !senderEmail || !safeSubject || !safeMessage) {
      return res.status(400).json({ 
        success: false, 
        message: 'Please fill in all required fields' 
      });
    }

    const contactMsg = await userService.createContactMessage(
      req.user._id,
      senderName,
      senderEmail,
      req.user.role || 'simpleUser',
      queryType || 'General Query',
      safeSubject,
      safeMessage,
      isDemoUser(req.user)
    );
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);

    // Create notifications for Admins (excluding the sender if they are an admin)
    const User = require('../models/User');
    const Notification = require('../models/Notification');
    const admins = await User.find({ role: { $in: ['admin', 'Admin'] }, ...getDemoUserFilter(req.user) });
    const io = req.app.get('io');

    let actionText = 'support message';
    if (queryType === 'Technical Issue') {
      actionText = 'technical issue';
    } else if (queryType === 'Account / Access') {
      actionText = 'account query';
    } else if (queryType === 'Feedback') {
      actionText = 'feedback';
    }
    const notifMessage = `New ${actionText} from ${senderName}`;

    for (const adminUser of admins) {
      // Do NOT create self-notification if admin is sending the message
      if (adminUser._id.toString() === req.user._id.toString()) {
        continue;
      }

      const notif = await Notification.create({
        user: adminUser._id,
        sender: req.user._id,
        message: notifMessage,
        type: 'support',
        isRead: false,
        contactMessageId: contactMsg._id,
        messageId: contactMsg._id
      });

      if (io) {
        io.emit(`notification_${adminUser._id}`, {
          ...notif.toObject(),
          sender: {
            _id: req.user._id,
            name: req.user.name,
            profilePhotoUrl: req.user.profilePhotoUrl || '',
            role: req.user.role,
            status: req.user.status
          }
        });
      }
    }

    if (io) {
      io.to(isDemoUser(req.user) ? 'demo-support' : 'main-support').emit('newContactMessage', contactMsg);
    }

    res.status(201).json({
      success: true,
      message: 'Your message has been submitted successfully.',
      data: contactMsg
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: error.message || 'Unable to submit your message.' 
    });
  }
};

// @desc    Get one support / contact message (Admin only)
// @route   GET /api/support/:id
// @access  Private/Admin
const getContactMessageById = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid message ID' });
    }
    const scope = demoSupportFilter(req.user);
    const message = await userService.getContactMessageById(req.params.id, scope);
    if (!message) return res.status(404).json({ success: false, message: 'Message not found' });
    res.status(200).json({ success: true, data: message });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all support / contact messages (Admin only)
// @route   GET /api/support and /api/user/contact
// @access  Private/Admin
const getContactMessages = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 5;
    const search = req.query.search || '';
    const queryType = req.query.queryType;
    const statusFilter = req.query.status;

    let filter = { ...demoSupportFilter(req.user) };
    if (queryType && queryType !== 'All') {
      filter.queryType = queryType;
    }
    if (statusFilter && statusFilter !== 'All') {
      if (statusFilter === 'Unread') filter.isRead = false;
      else if (statusFilter === 'Read') filter.isRead = true;
      else if (statusFilter === 'Resolved') filter.status = 'resolved';
      else if (statusFilter === 'Pending') filter.status = 'pending';
    }

    const data = await userService.getContactMessages(filter, page, limit, search, demoSupportFilter(req.user));
    res.status(200).json({
      success: true,
      ...data
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Mark support message as read (Admin only)
// @route   PATCH /api/user/contact/:id/read
// @access  Private/Admin
const markContactMessageRead = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const isRead = typeof req.body?.isRead === 'boolean' ? req.body.isRead : true;
    const message = await userService.markContactMessageRead(req.params.id, isRead, demoSupportFilter(req.user));
    if (!message) return res.status(404).json({ success: false, message: 'Message not found' });
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);
    res.status(200).json({ success: true, data: message });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Mark support message as resolved (Admin only)
// @route   PATCH /api/user/contact/:id/resolve
// @access  Private/Admin
const markContactMessageResolved = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const { status } = req.body;
    const message = await userService.markContactMessageResolved(req.params.id, status || 'resolved', demoSupportFilter(req.user));
    if (!message) return res.status(404).json({ success: false, message: 'Message not found' });
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);
    res.status(200).json({ success: true, data: message });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete support message (Admin only)
// @route   DELETE /api/user/contact/:id
// @access  Private/Admin
const deleteContactMessage = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const message = await userService.deleteContactMessage(req.params.id, demoSupportFilter(req.user));
    if (!message) return res.status(404).json({ success: false, message: 'Message not found' });
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);
    res.status(200).json({ success: true, message: 'Support message deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const replyToContactMessage = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const reply = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!reply) return res.status(400).json({ success: false, message: 'Reply cannot be empty.' });
    const ContactMessage = require('../models/ContactMessage');
    const updated = await ContactMessage.findOneAndUpdate(
      { _id: req.params.id, ...demoSupportFilter(req.user) },
      { $push: { replies: { sender: req.user._id, name: req.user.name, role: req.user.role, message: reply, createdAt: new Date() } } },
      { new: true }
    ).populate('sender', 'name email role status profilePhotoUrl');
    if (!updated) return res.status(404).json({ success: false, message: 'Support message not found.' });
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);
    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update user chat access (admin only)
// @route   PATCH /api/user/:id/chat-access
// @access  Private/Admin
const updateUserChatAccess = async (req, res) => {
  try {
    if (await rejectDemoUserManagement(req, res)) return;
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const { canAccessChat } = req.body;

    const updated = await userService.updateUserChatAccess(req.params.id, canAccessChat, getDemoUserFilter(req.user));

    if (!updated) {
      return res.status(404).json({ message: 'User not found.' });
    }

    await syncChatSocketAccess(req.app.get('io'), updated);
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);

    res.json({ _id: updated._id, name: updated.name, email: updated.email, role: updated.role, canAccessChat: updated.canAccessChat });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = { 
  uploadProfilePhoto,
  updateProfile, 
  updatePassword, 
  getAllUsers, 
  getAssignableUsers, 
  updateUserRole, 
  updateUserChatAccess,
  submitContactMessage,
  getContactMessageById,
  getContactMessages,
  markContactMessageRead,
  markContactMessageResolved,
  deleteContactMessage,
  replyToContactMessage
};
