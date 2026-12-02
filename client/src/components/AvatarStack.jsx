import React from 'react';
import UserAvatar from './UserAvatar';

export default function AvatarStack({ users, showSingleUserName = false, showLabel = true }) {
  const assignedUsers = users || [];
  const label = assignedUsers.length === 0
    ? 'Unassigned'
    : showSingleUserName && assignedUsers.length === 1
      ? assignedUsers[0].name || 'Unknown user'
      : `${assignedUsers.length} assigned`;

  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {assignedUsers.length > 0 && (
        <span className="flex shrink-0 -space-x-2" aria-hidden="true">
          {assignedUsers.slice(0, 3).map((assignedUser, index) => (
            <UserAvatar
              key={assignedUser._id || `${assignedUser.name}-${index}`}
              user={assignedUser}
              size="sm"
              className="ring-2 ring-slate-800"
            />
          ))}
          {assignedUsers.length > 3 && (
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-600 bg-slate-700 text-[10px] font-bold text-slate-100 ring-2 ring-slate-800">
              +{assignedUsers.length - 3}
            </span>
          )}
        </span>
      )}
      {showLabel && <span className="truncate">{label}</span>}
    </span>
  );
}
