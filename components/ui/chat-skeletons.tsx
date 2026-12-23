'use client';

import * as React from 'react';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Lightweight skeleton mirroring the Silica Landing Page hero & navbar geometry.
 * Never shows chat columns on the Landing Page.
 */
export function LandingPageSkeleton() {
  return (
    <div
      className="min-h-dvh w-full bg-[#FAF9FF] text-[#1D1B2B] dark:bg-[#0D0C14] dark:text-[#F4F3FA]"
      role="status"
      aria-label="Loading Silica"
    >
      {/* Top Navbar */}
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-8 w-8 rounded-xl" variant="lavender" />
          <Skeleton className="h-4 w-20 rounded-md" />
        </div>
        <div className="hidden md:flex items-center gap-6">
          <Skeleton className="h-3 w-14 rounded-md" />
          <Skeleton className="h-3 w-16 rounded-md" />
          <Skeleton className="h-3 w-14 rounded-md" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-16 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" variant="lavender" />
        </div>
      </div>

      {/* Hero Section */}
      <div className="mx-auto flex max-w-5xl flex-col items-center px-4 pt-12 pb-16 text-center sm:px-6 sm:pt-16">
        <Skeleton className="mb-5 h-6 w-44 rounded-full" variant="lavender" />
        <Skeleton className="h-10 w-4/5 max-w-xl rounded-xl sm:h-14" />
        <Skeleton className="mt-3 h-10 w-3/5 max-w-md rounded-xl sm:h-14" />
        <Skeleton className="mt-5 h-4 w-full max-w-lg rounded-md" />
        <Skeleton className="mt-2 h-4 w-2/3 max-w-md rounded-md" />
        <div className="mt-8 flex items-center gap-3">
          <Skeleton className="h-11 w-36 rounded-full" variant="lavender" />
          <Skeleton className="h-11 w-32 rounded-full" />
        </div>
        <div className="mt-12 w-full max-w-4xl overflow-hidden rounded-3xl border border-[#E5E2F5] bg-white p-4 shadow-sm dark:border-[#242236] dark:bg-[#151520]">
          <Skeleton className="h-64 w-full rounded-2xl sm:h-80" variant="lavender" />
        </div>
      </div>
    </div>
  );
}

/**
 * Clean centered login/signup card skeleton mirroring AuthContainer geometry.
 */
export function AuthPageSkeleton() {
  return (
    <div
      className="flex min-h-dvh w-full items-center justify-center bg-[#ECEEFF] p-4 dark:bg-[#0C0C14]"
      role="status"
      aria-label="Loading sign in"
    >
      <div className="w-full max-w-md space-y-6 rounded-3xl border border-[#E5E2F5] bg-white p-6 shadow-sm dark:border-[#242236] dark:bg-[#151520] sm:p-8">
        <div className="flex flex-col items-center gap-3">
          <Skeleton className="h-12 w-12 rounded-2xl" variant="lavender" />
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-3 w-52 rounded-md" />
        </div>
        <Skeleton className="h-11 w-full rounded-xl" variant="lavender" />
        <div className="space-y-3">
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
        <Skeleton className="h-11 w-full rounded-xl" variant="lavender" />
        <div className="flex justify-center">
          <Skeleton className="h-3 w-40 rounded-md" />
        </div>
      </div>
    </div>
  );
}

/**
 * Compact localized skeleton for the 24-hour Stories horizontal strip so slow story fetches
 * never block the conversation list or the rest of the workspace.
 */
export function StoriesTraySkeleton({ count = 5 }: { count?: number }) {
  return (
    <div
      className="flex items-start gap-3 overflow-x-auto px-0.5 pt-1.5 pb-1 no-scrollbar"
      role="status"
      aria-label="Loading stories"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex w-[3.625rem] shrink-0 flex-col items-center gap-1.5"
        >
          <Skeleton
            className="h-[3.125rem] w-[3.125rem] rounded-full"
            variant={idx === 0 ? 'lavender' : 'default'}
          />
          <Skeleton className="h-2.5 w-11 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/**
 * Full-screen 4-column floating Whisper workspace skeleton shown during initial session hydration.
 * Mirrors the exact geometry of AppShell so there is zero layout shift when auth resolves.
 */
export function AppShellSkeleton() {
  return (
    <div
      className="flex h-dvh w-full max-w-[100vw] flex-col overflow-hidden bg-[#ECEEFF] dark:bg-[#0C0C14] md:p-3 lg:p-4"
      role="status"
      aria-label="Loading Silica workspace"
    >
      <div className="flex flex-1 min-h-0 w-full flex-col overflow-hidden bg-white dark:bg-[#151520] md:rounded-[1.625rem] md:border md:border-[#E5E2F5] md:dark:border-[#242236] md:shadow-[0_24px_60px_-20px_rgba(44,39,88,0.16)]">
        {/* Mobile header skeleton */}
        <div className="flex h-14 items-center justify-between border-b border-[#EEECF7] px-4 md:hidden dark:border-[#242236]">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-8 w-8 rounded-xl" variant="lavender" />
            <Skeleton className="h-4 w-24 rounded-md" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-8 rounded-full" />
            <Skeleton className="h-8 w-8 rounded-full" />
          </div>
        </div>

        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Column 1: Left Navigation Rail Skeleton */}
          <div className="hidden md:flex w-[14rem] shrink-0 flex-col justify-between border-r border-[#EEECF7] bg-[#FDFCFF] p-4 dark:border-[#242236] dark:bg-[#14141F]">
            <div className="space-y-5">
              {/* Brand header */}
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-9 w-9 rounded-xl" variant="lavender" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-20 rounded-md" />
                    <Skeleton className="h-2.5 w-14 rounded-md" />
                  </div>
                </div>
                <Skeleton className="h-7 w-7 rounded-full" />
              </div>

              {/* Global Sidebar Search Pill */}
              <Skeleton className="h-9 w-full rounded-xl" />

              {/* Primary Navigation Items */}
              <div className="space-y-2 pt-1">
                <Skeleton className="h-10 w-full rounded-2xl" variant="lavender" />
                <Skeleton className="h-10 w-full rounded-2xl" />
                <Skeleton className="h-10 w-full rounded-2xl" />
                <Skeleton className="h-10 w-full rounded-2xl" />
              </div>
            </div>

            {/* Bottom Profile Card Skeleton */}
            <div className="flex items-center gap-2.5 rounded-2xl border border-[#EEECF7] bg-white p-2.5 dark:border-[#242236] dark:bg-[#1B1A2B]">
              <Skeleton className="h-9 w-9 rounded-full shrink-0" />
              <div className="flex-1 space-y-1.5 min-w-0">
                <Skeleton className="h-3 w-24 rounded-md" />
                <Skeleton className="h-2.5 w-16 rounded-md" />
              </div>
            </div>
          </div>

          {/* Column 2: My Chats List Panel Skeleton */}
          <div className="flex h-full w-full flex-col border-r border-[#EEECF7] bg-white dark:border-[#242236] dark:bg-[#151520] md:w-[18.75rem] lg:w-[20.25rem] shrink-0">
            <div className="px-4 pt-4 pb-3 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-5 w-24 rounded-lg" />
                  <Skeleton className="h-6 w-7 rounded-full" variant="lavender" />
                </div>
                <div className="flex items-center gap-1.5">
                  <Skeleton className="h-8 w-8 rounded-full" />
                  <Skeleton className="h-8 w-8 rounded-full" />
                </div>
              </div>
              <Skeleton className="h-10 w-full rounded-xl" />
              <div className="flex items-center justify-between pt-0.5">
                <Skeleton className="h-3.5 w-28 rounded-md" />
                <Skeleton className="h-5 w-16 rounded-full" variant="mint" />
              </div>
            </div>
            <ConversationListSkeleton count={6} showActiveHighlight />
          </div>

          {/* Column 3: Active Chat Card Skeleton */}
          <div className="hidden md:flex flex-1 min-w-0 gap-3 bg-[#FAF9FF] p-2.5 lg:p-3 dark:bg-[#10101A]">
            <div className="flex h-full flex-1 min-w-0 flex-col overflow-hidden rounded-2xl border border-[#ECEAF7] bg-white shadow-xs dark:border-[#242236] dark:bg-[#13131D]">
              {/* Signature Lavender-Orchid Gradient Header Skeleton */}
              <div className="flex h-16 items-center justify-between bg-gradient-to-r from-[#FAF9FF] via-[#F2EAFF] to-[#E2C0FA] px-4 shrink-0 border-b border-[#EDE6FA] dark:from-[#1B1A2B] dark:via-[#241F3B] dark:to-[#32214A] dark:border-white/8">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-full" variant="lavender" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-32 rounded-md" variant="lavender" />
                    <Skeleton className="h-2.5 w-40 rounded-md" variant="lavender" />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Skeleton className="h-8 w-8 rounded-full" variant="lavender" />
                  <Skeleton className="h-8 w-8 rounded-full" variant="lavender" />
                </div>
              </div>

              {/* Message Feed Lattice Skeleton */}
              <div className="bg-chat-lattice flex-1 overflow-hidden">
                <MessageFeedSkeleton />
              </div>

              {/* Signature Dark Obsidian Bottom Composer Skeleton */}
              <div className="flex items-center gap-2.5 bg-[#16151E] px-3.5 py-3 border-t border-white/6">
                <div className="flex flex-1 items-center gap-2 rounded-full bg-[#272535] border border-white/8 px-3 py-2">
                  <Skeleton className="h-6 w-6 rounded-full" variant="dark" />
                  <Skeleton className="h-6 w-6 rounded-full" variant="dark" />
                  <Skeleton className="h-3.5 flex-1 max-w-[11.25rem] rounded-md" variant="dark" />
                  <Skeleton className="ml-auto h-6 w-6 rounded-full" variant="dark" />
                </div>
                <Skeleton className="h-10 w-10 rounded-full shrink-0" variant="dark" />
              </div>
            </div>

            {/* Column 4: Desktop Dark Charcoal-Plum Details Panel Skeleton */}
            <div className="hidden xl:flex w-[18.5rem] shrink-0 h-full flex-col gap-3">
              <div className="rounded-2xl bg-[#262433] p-5 border border-white/6 dark:bg-[#1E1C2B]">
                <div className="flex flex-col items-center space-y-2.5 pt-1">
                  <Skeleton className="h-14 w-14 rounded-full" variant="dark" />
                  <Skeleton className="h-4 w-28 rounded-md" variant="dark" />
                  <Skeleton className="h-2.5 w-36 rounded-md" variant="dark" />
                </div>
                <div className="mt-5 space-y-2">
                  <Skeleton className="h-2.5 w-full rounded-md" variant="dark" />
                  <Skeleton className="h-2.5 w-5/6 rounded-md" variant="dark" />
                  <Skeleton className="h-2.5 w-2/3 rounded-md" variant="dark" />
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-white/8 pt-3.5">
                  <Skeleton className="h-3 w-24 rounded-md" variant="dark" />
                  <Skeleton className="h-7 w-7 rounded-lg" variant="dark" />
                </div>
                <div className="mt-4 border-t border-white/8 pt-3.5 space-y-2.5">
                  <div className="flex justify-between">
                    <Skeleton className="h-3 w-20 rounded-md" variant="dark" />
                    <Skeleton className="h-3 w-14 rounded-md" variant="dark" />
                  </div>
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-8 w-8 rounded-full" variant="dark" />
                    <Skeleton className="h-8 w-8 rounded-full -ml-3" variant="dark" />
                    <Skeleton className="h-8 w-8 rounded-full" variant="dark" />
                  </div>
                </div>
              </div>

              <div className="flex-1 rounded-2xl bg-[#13121A] p-5 border border-white/6 flex flex-col justify-between">
                <div className="flex flex-col items-center space-y-2">
                  <Skeleton className="h-4 w-32 rounded-md" variant="dark" />
                  <Skeleton className="h-2.5 w-44 rounded-md" variant="dark" />
                </div>
                <div className="grid grid-cols-3 gap-2 my-4">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-white/5 border border-white/8 p-3 flex flex-col items-center gap-1.5"
                    >
                      <Skeleton className="h-4 w-4 rounded-md" variant="dark" />
                      <Skeleton className="h-4 w-6 rounded-md" variant="dark" />
                      <Skeleton className="h-2.5 w-9 rounded-md" variant="dark" />
                    </div>
                  ))}
                </div>
                <Skeleton className="h-9 w-full rounded-xl" variant="dark" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Staggered sidebar conversation rows matching Whisper's mint-highlight & presence row geometry.
 */
export function ConversationListSkeleton({
  count = 6,
  showActiveHighlight = false,
}: {
  count?: number;
  showActiveHighlight?: boolean;
}) {
  const nameWidths = ['w-28', 'w-24', 'w-32', 'w-20', 'w-28', 'w-24'];
  const previewWidths = ['w-40', 'w-32', 'w-44', 'w-36', 'w-28', 'w-36'];

  return (
    <div
      className="px-2 pb-3 space-y-1.5"
      role="status"
      aria-label="Loading conversations"
    >
      {Array.from({ length: count }).map((_, idx) => {
        const isFirstMint = showActiveHighlight && idx === 0;
        return (
          <div
            key={idx}
            className={`flex items-center gap-3 rounded-2xl px-3 py-3 ${
              isFirstMint
                ? 'bg-[#E9F9EA]/75 dark:bg-[#192F23]/75'
                : 'bg-transparent'
            }`}
          >
            <div className="relative shrink-0">
              <Skeleton
                className="h-10 w-10 rounded-full"
                variant={isFirstMint ? 'mint' : 'default'}
              />
              <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-white ring-2 ring-white dark:bg-[#151520] dark:ring-[#151520]" />
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Skeleton
                    className={`h-3.5 rounded-md ${nameWidths[idx % nameWidths.length]}`}
                    variant={isFirstMint ? 'mint' : 'default'}
                  />
                  <Skeleton
                    className="h-2.5 w-10 rounded-full"
                    variant={isFirstMint ? 'mint' : 'lavender'}
                  />
                </div>
                <Skeleton
                  className="h-2.5 w-9 rounded-md"
                  variant={isFirstMint ? 'mint' : 'default'}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <Skeleton
                  className={`h-3 rounded-md ${previewWidths[idx % previewWidths.length]}`}
                  variant={isFirstMint ? 'mint' : 'default'}
                />
                {idx === 1 && (
                  <Skeleton className="h-4 w-5 rounded-full shrink-0" variant="lavender" />
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Alternating incoming & outgoing message bubble skeletons matching Whisper's charcoal-plum cards,
 * top author/timestamp rows, reaction pills, and image attachment previews.
 */
export function MessageFeedSkeleton() {
  return (
    <div
      className="flex flex-col gap-3.5 px-4 py-5"
      role="status"
      aria-label="Loading messages"
    >
      {/* Centered Date Separator Pill */}
      <div className="relative my-1 flex items-center justify-center px-6">
        <div className="absolute inset-x-6 border-t border-[#ECEAF7] dark:border-[#242236]" />
        <Skeleton className="relative h-5 w-16 rounded-full" variant="lavender" />
      </div>

      {/* Incoming Message 1 */}
      <div className="flex items-start gap-3">
        <Skeleton className="h-8 w-8 rounded-full shrink-0 mt-0.5" variant="lavender" />
        <div className="flex flex-col items-start gap-1.5 max-w-[72%]">
          <div className="flex items-center gap-1.5 px-0.5">
            <Skeleton className="h-3 w-20 rounded-md" />
            <Skeleton className="h-2.5 w-11 rounded-md" />
          </div>
          <div className="rounded-2xl rounded-tl-sm bg-[#3E3B52]/90 dark:bg-[#2A283D] px-4 py-3 space-y-2 w-[16.25rem] sm:w-[19.375rem] shadow-xs">
            <Skeleton className="h-3 w-full rounded-md" variant="dark" />
            <Skeleton className="h-3 w-4/5 rounded-md" variant="dark" />
          </div>
          {/* Reaction pill ghost */}
          <div className="flex items-center gap-1.5 mt-0.5">
            <Skeleton className="h-5 w-11 rounded-full" variant="lavender" />
            <Skeleton className="h-5 w-10 rounded-full" />
          </div>
        </div>
      </div>

      {/* Outgoing Message 1 */}
      <div className="flex items-start justify-end gap-3">
        <div className="flex flex-col items-end gap-1.5 max-w-[72%]">
          <div className="flex items-center gap-1.5 px-0.5">
            <Skeleton className="h-3 w-3 rounded-full" variant="lavender" />
            <Skeleton className="h-3 w-10 rounded-md" />
            <Skeleton className="h-2.5 w-11 rounded-md" />
          </div>
          <div className="rounded-2xl rounded-tr-sm bg-[#35314C]/92 dark:bg-[#463E74]/85 px-4 py-3 space-y-2 w-[13.75rem] sm:w-[16.875rem] shadow-xs">
            <Skeleton className="h-3 w-full rounded-md" variant="dark" />
            <Skeleton className="h-3 w-3/5 rounded-md" variant="dark" />
          </div>
        </div>
      </div>

      {/* Incoming Message 2 with Photo Attachment Card Skeleton */}
      <div className="flex items-start gap-3">
        <Skeleton className="h-8 w-8 rounded-full shrink-0 mt-0.5" variant="lavender" />
        <div className="flex flex-col items-start gap-1.5 max-w-[72%]">
          <div className="flex items-center gap-1.5 px-0.5">
            <Skeleton className="h-3 w-24 rounded-md" />
            <Skeleton className="h-2.5 w-11 rounded-md" />
          </div>
          <div className="rounded-2xl rounded-tl-sm bg-[#3E3B52]/90 dark:bg-[#2A283D] p-3 space-y-2.5 w-[14.6875rem] sm:w-[16.25rem] shadow-xs">
            <Skeleton className="h-32 w-full rounded-xl" variant="dark" />
            <Skeleton className="h-3 w-4/5 rounded-md" variant="dark" />
          </div>
        </div>
      </div>

      {/* Outgoing Short Reply */}
      <div className="flex items-start justify-end gap-3">
        <div className="flex flex-col items-end gap-1.5 max-w-[72%]">
          <div className="flex items-center gap-1.5 px-0.5">
            <Skeleton className="h-3 w-3 rounded-full" variant="lavender" />
            <Skeleton className="h-3 w-10 rounded-md" />
            <Skeleton className="h-2.5 w-11 rounded-md" />
          </div>
          <div className="rounded-2xl rounded-tr-sm bg-[#35314C]/92 dark:bg-[#463E74]/85 px-4 py-3 w-[10.625rem] sm:w-[13.125rem] shadow-xs">
            <Skeleton className="h-3 w-full rounded-md" variant="dark" />
          </div>
        </div>
      </div>
    </div>
  );
}

