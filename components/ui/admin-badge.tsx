'use client';

import * as React from 'react';
import { Crown, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { UserProfile } from '@/types/database.types';

export const SUPER_ADMIN_EMAIL = 'amalpradhan170@gmail.com';

/**
 * Determines whether a user profile or email belongs to the Super Admin account
 * (`amalpradhan170@gmail.com`), ensuring consistent recognition across 1:1 chats,
 * group conversations, contact profiles, and the Admin Panel.
 */
export function isAdminUserProfile(
  profile?: UserProfile | null,
  emailHint?: string | null
): boolean {
  if (!profile && !emailHint) return false;
  if (profile?.is_admin === true) return true;

  const email = (profile?.email || emailHint || '').trim().toLowerCase();
  if (email === SUPER_ADMIN_EMAIL) return true;

  const username = (profile?.username || '').trim().toLowerCase();
  if (
    username === 'amalpradhan170' ||
    username.startsWith('amalpradhan170_') ||
    username === 'amal_pradhan' ||
    username === 'amalpradhan'
  ) {
    return true;
  }

  const displayName = (profile?.display_name || '').trim().toLowerCase();
  if (displayName === 'amal pradhan' || displayName === 'amalpradhan170') {
    return true;
  }

  return false;
}

export interface AdminBadgeProps {
  size?: 'xs' | 'sm' | 'md';
  showVerifiedIcon?: boolean;
  className?: string;
}

/**
 * Luxury 24K Gold-Amber & Obsidian Executive "Admin" Tag Badge.
 * Rendered next to the Admin's name and User ID across all direct chats,
 * group chats, profile cards, and the Admin Panel.
 */
export const AdminBadge = React.memo(function AdminBadge({
  size = 'sm',
  showVerifiedIcon = true,
  className,
}: AdminBadgeProps) {
  const sizeClasses =
    size === 'xs'
      ? 'px-1.5 py-[0.0625rem] text-[0.5625rem] gap-1 rounded-md'
      : size === 'md'
      ? 'px-2.5 py-0.5 text-[0.6875rem] gap-1.5 rounded-lg'
      : 'px-2 py-0.5 text-[0.625rem] gap-1 rounded-md';

  const iconClasses =
    size === 'xs'
      ? 'h-2.5 w-2.5'
      : size === 'md'
      ? 'h-3.5 w-3.5'
      : 'h-3 w-3';

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center font-extrabold tracking-wide select-none whitespace-nowrap',
        'border border-[#F59E0B]/60 bg-gradient-to-r from-[#1A1008] via-[#2B190C] to-[#1A1008]',
        'text-[#FDE68A] shadow-[0_2px_10px_rgba(245,158,11,0.28)] ring-1 ring-inset ring-[#FBBF24]/25',
        sizeClasses,
        className
      )}
      title="Official Silica Super Admin (amalpradhan170@gmail.com)"
    >
      <Crown
        className={cn(
          iconClasses,
          'shrink-0 text-[#FBBF24] fill-[#F59E0B]/35 drop-shadow-[0_0_4px_rgba(251,191,36,0.6)]'
        )}
      />
      <span className="bg-gradient-to-r from-[#FEF08A] via-[#FBBF24] to-[#FB923C] bg-clip-text text-transparent font-black">
        Admin
      </span>
      {showVerifiedIcon && (
        <ShieldCheck
          className={cn(
            iconClasses,
            'shrink-0 text-[#34D399] drop-shadow-[0_0_4px_rgba(52,211,153,0.45)]'
          )}
        />
      )}
    </span>
  );
});
