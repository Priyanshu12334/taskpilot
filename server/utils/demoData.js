const DEMO_EMAILS = [
  'admin@demo.com',
  'member@demo.com',
  'rohan@demo.com',
  'ananya@demo.com',
  'rohit@demo.com',
  'priya@demo.com'
];
const isDemoEmail = (email) => typeof email === 'string' && /@demo\.com$/i.test(email);
const isDemoUser = (user) => Boolean(user?.isDemo === true || isDemoEmail(user?.email));
const getDemoDataFilter = (user) => isDemoUser(user) ? { isDemo: true } : { isDemo: { $ne: true } };
// Demo account emails are reserved, so include them in demo user rosters even if
// an older database record has a missing/incorrect isDemo flag. Keep them out of
// real user rosters as well. Other models continue to use getDemoDataFilter.
const getDemoUserFilter = (user) => isDemoUser(user)
  ? { $or: [{ isDemo: true }, { email: /@demo\.com$/i }] }
  : { isDemo: { $ne: true }, email: { $not: /@demo\.com$/i } };

module.exports = { DEMO_EMAILS, isDemoEmail, isDemoUser, getDemoDataFilter, getDemoUserFilter };
