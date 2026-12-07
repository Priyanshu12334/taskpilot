import clsx from 'clsx';

export default function RoleBadge({ role, size = 'sm', className = '', variant = 'default' }) {
  const normalizedRole = typeof role === 'string' ? role.toLowerCase().replace(/[\s_-]+/g, '') : '';
  const isAdmin = normalizedRole === 'admin';
  const isMember = normalizedRole === 'member';
  const isPendingUser = ['pendinguser', 'simpleuser', 'pending'].includes(normalizedRole);
  const label = isAdmin ? 'Admin' : isMember ? 'Member' : 'Pending User';
  const colorClass = variant === 'message-card'
    ? (isAdmin ? 'bg-emerald-500/80' : isPendingUser ? 'bg-amber-600/80' : 'bg-blue-600/80')
    : (isAdmin ? 'bg-emerald-700' : isPendingUser ? 'bg-amber-600' : 'bg-blue-600');
  const badgeStyle = isMember && variant !== 'message-card' ? { backgroundColor: '#2563eb' } : undefined;
  const sizeClass = size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[10px]';

  return (
    <span className={clsx('inline-flex items-center rounded-full font-medium text-white', sizeClass, colorClass, className)} style={badgeStyle}>
      {label}
    </span>
  );
}
