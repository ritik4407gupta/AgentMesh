import { useState } from 'react';
import { Shield, Cpu } from 'lucide-react';
import type { AgentRole } from '../shared/types';

interface AgentAvatarProps {
  src: string;
  name: string;
  role: AgentRole;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES: Record<NonNullable<AgentAvatarProps['size']>, string> = {
  sm: 'w-8 h-8 rounded-md',
  md: 'w-11 h-11 rounded-lg',
  lg: 'w-14 h-14 rounded-lg',
  xl: 'w-16 h-16 rounded-xl',
};

export function AgentAvatar({ src, name, role, size = 'md' }: AgentAvatarProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-600`}
        aria-hidden="true"
      >
        {role === 'verifier' ? <Shield className="w-4 h-4" /> : <Cpu className="w-4 h-4" />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${name} agent emblem`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} object-cover border border-slate-200 bg-slate-50 shrink-0`}
    />
  );
}
