import { useState } from 'react';
import { getAvatarColorClass, getInitials } from '../utils/chatLogic';

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  seed?: string | number;
  size?: 'sm' | 'md' | 'lg';
  online?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
};

export function Avatar({ name, avatarUrl, seed, size = 'md', online }: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(avatarUrl) && !imgFailed;
  const sizeClass = SIZE_CLASSES[size];
  const colorClass = getAvatarColorClass(seed ?? name);

  return (
    <div className="relative inline-flex shrink-0">
      {showImage ? (
        <img
          src={avatarUrl!}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${sizeClass} rounded-full object-cover border border-slate-200 dark:border-slate-700`}
        />
      ) : (
        <div
          aria-hidden="true"
          className={`${sizeClass} ${colorClass} rounded-full flex items-center justify-center font-semibold tracking-tight select-none`}
        >
          {getInitials(name)}
        </div>
      )}
      {typeof online === 'boolean' && (
        <span
          aria-label={online ? 'Online' : 'Offline'}
          title={online ? 'Online' : 'Offline'}
          className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 transition-colors duration-200 ${
            online ? 'bg-emerald-500 animate-presence-ping' : 'bg-slate-300 dark:bg-slate-600'
          }`}
        />
      )}
    </div>
  );
}
