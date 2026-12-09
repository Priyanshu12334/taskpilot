const User = require('../models/User');
const ContactMessage = require('../models/ContactMessage');

const supportTicketDefinitions = [
  ['member@demo.com', 'Technical Issue', 'Task filters on mobile', 'Could we keep the selected status filter when returning from a task detail view?'],
  ['rohit@demo.com', 'Feedback', 'Team workload overview', 'A quick view of completed versus active work helps us plan handoffs. The new workload panel is useful.'],
];

const restoreSeededDemoSupportTickets = async () => {
  const users = await User.find({ email: { $in: supportTicketDefinitions.map(([email]) => email) } })
    .select('_id name email role')
    .lean();
  const byEmail = new Map(users.map(user => [user.email.toLowerCase(), user]));
  const defaults = supportTicketDefinitions.map(([email, queryType, subject, message]) => {
    const sender = byEmail.get(email);
    if (!sender) return null;
    return {
      isDemo: true,
      isSeeded: true,
      sender: sender._id,
      name: sender.name,
      email: sender.email,
      role: sender.role,
      queryType,
      subject,
      message,
      isRead: false,
      status: 'pending',
      replies: [],
    };
  }).filter(Boolean);

  for (const ticket of defaults) {
    await ContactMessage.updateOne(
      { isDemo: true, isSeeded: { $ne: true }, email: ticket.email, subject: ticket.subject, message: ticket.message },
      { $set: { isSeeded: true, status: 'pending', isRead: false, replies: [] } }
    );
    const exists = await ContactMessage.exists({ isDemo: true, isSeeded: true, email: ticket.email, subject: ticket.subject });
    if (!exists) await ContactMessage.create(ticket);
  }
  return { supportTicketCount: defaults.length };
};

module.exports = { restoreSeededDemoSupportTickets, supportTicketDefinitions };
