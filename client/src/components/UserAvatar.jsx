import React, { useEffect, useState } from 'react';

const avatarSizes = {
  xs: 'h-5 w-5 text-[10px]',
  sm: 'h-7 w-7 text-xs',
  md: 'h-9 w-9 text-sm',
  team: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-11 w-11 text-base',
  '2xl': 'h-12 w-12 text-lg',
};

export const getAvatarStyle = (user) => {
  if (user?.status?.toLowerCase() === 'blocked') {
    return 'bg-red-500 border-2 border-red-300 text-white font-semibold';
  }
  const role = user?.role?.toLowerCase();
  if (role === 'pendinguser' || role === 'simpleuser' || role === 'pending') {
    return 'bg-yellow-600 border-2 border-yellow-400 text-white font-semibold';
  }
  if (role === 'admin') {
    return 'bg-emerald-700 border-2 border-emerald-500 text-white font-semibold';
  }
  return 'bg-blue-600 border-2 border-blue-400 text-white font-semibold';
};

export const getRoleStyle = (role) => {
  const normalizedRole = role?.toLowerCase();
  if (normalizedRole === 'pendinguser' || normalizedRole === 'simpleuser' || normalizedRole === 'pending') {
    return 'bg-yellow-600 border border-yellow-400 text-white';
  }
  if (normalizedRole === 'admin') {
    return 'bg-emerald-700 border border-emerald-500 text-white';
  }
  if (normalizedRole === 'member') {
    return 'bg-blue-600 border border-blue-400 text-white';
  }
  return 'bg-blue-600 border border-blue-400 text-white';
};

export default function UserAvatar({
  user,
  size = 'sm',
  className = '',
  shapeClassName = 'rounded-full',
  photoClassName = '',
}) {
  const photoUrl = user?.profilePhotoUrl || '';
  const [failedPhotoUrl, setFailedPhotoUrl] = useState('');
  const showFallback = !photoUrl || failedPhotoUrl === photoUrl;
  const role = user?.role?.toLowerCase();
  const fallbackColor = getAvatarStyle(user);
  const useBlueFallback = showFallback
    && fallbackColor === 'bg-blue-600 border-2 border-blue-400 text-white font-semibold';
  // Keep member avatars blue without changing the app-wide blue-to-green palette.
  const fallbackStyle = useBlueFallback
    ? { backgroundColor: '#2563eb', borderColor: '#60a5fa' }
    : undefined;
  const borderColor = role === 'admin'
    ? 'border-emerald-500/70'
    : role === 'member'
      ? 'border-cyan-500/70'
      : 'border-slate-600/70';

  useEffect(() => {
    setFailedPhotoUrl('');
  }, [photoUrl]);

  const initial = user?.name?.trim()?.charAt(0)?.toUpperCase() || '?';
  const avatarColorClasses = showFallback
    ? fallbackColor
    : `border ${borderColor} bg-slate-700 text-slate-200 ${photoClassName}`;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${shapeClassName} ${avatarColorClasses} font-semibold ${avatarSizes[size] || avatarSizes.sm} ${className}`}
      style={fallbackStyle}
    >
      {photoUrl && failedPhotoUrl !== photoUrl ? (
        <img
          src={photoUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailedPhotoUrl(photoUrl)}
        />
      ) : initial}
    </span>
  );
}
