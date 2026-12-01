'use client';

import * as React from 'react';
import { Sparkles, Cpu, Volume2, ChevronDown, ChevronUp } from 'lucide-react';
import {
  detectEagleDeviceTierInIdle,
  getCachedEagleTierDiagnostics,
  setEagleDeviceTierOverride,
  type EagleDeviceTier,
  type EagleTierDiagnostics,
} from '@/lib/services/eagle-device-tier';

export function AboutCreditsCard() {
  const [expanded, setExpanded] = React.useState(false);
  const [diag, setDiag] = React.useState<EagleTierDiagnostics | null>(() =>
    getCachedEagleTierDiagnostics()
  );

  React.useEffect(() => {
    void detectEagleDeviceTierInIdle((resolved) => {
      setDiag(resolved);
    });
  }, []);

  const currentTier: EagleDeviceTier = diag?.tier || 'mid';

  const handleSelectTier = (tier: EagleDeviceTier) => {
    const updated = setEagleDeviceTierOverride(tier);
    setDiag(updated);
  };

  return (
    <div className="mt-2.5 rounded-2xl border border-[#ECEAF7] bg-[#FAF9FF] p-3 dark:border-[#27253B] dark:bg-[#1B1A2A] space-y-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between text-left cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#4B4470] dark:text-[#CFC9EC]">
          <Sparkles className="h-3.5 w-3.5 text-[#7A68F0] dark:text-[#D9F99D]" />
          <span>About &amp; 3D Eagle Credits</span>
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#6D5CE7] dark:text-[#D9F99D]">
          <span>
            {currentTier === 'high'
              ? 'High 3D'
              : currentTier === 'mid'
              ? 'Mid 3D'
              : 'Low Video'}
          </span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="space-y-2.5 border-t border-[#E6E2F8] pt-2.5 text-[11px] text-[#6E6A86] dark:border-[#2C2944] dark:text-[#A4A0BC]">
          <div className="space-y-1">
            <p className="font-semibold text-[#1D1B2B] dark:text-white flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-[#7A68F0]" />
              <span>Adaptive Eagle Flight Tier</span>
            </p>
            <div className="grid grid-cols-3 gap-1 pt-0.5">
              {(['high', 'mid', 'low'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleSelectTier(t)}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-semibold uppercase transition-colors cursor-pointer ${
                    currentTier === t
                      ? 'border-[#6D5CE7] bg-[#6D5CE7] text-white dark:border-[#A855F7] dark:bg-[#A855F7]'
                      : 'border-[#E2DDF6] bg-white text-[#4B4470] hover:bg-[#F3F0FF] dark:border-[#2E2A47] dark:bg-[#151422] dark:text-[#CFC9EC]'
                  }`}
                >
                  {t === 'high'
                    ? 'High (3D)'
                    : t === 'mid'
                    ? 'Mid (Lite)'
                    : 'Low (Video)'}
                </button>
              ))}
            </div>
            {diag && (
              <p className="text-[10px] text-[#8D89A3] pt-0.5">
                {diag.measuredFps} FPS • {diag.hardwareConcurrency} cores
                {diag.deviceMemoryGb ? ` • ${diag.deviceMemoryGb}GB RAM` : ''} •{' '}
                {diag.effectiveType.toUpperCase()}
              </p>
            )}
          </div>

          <div className="space-y-1 border-t border-[#E6E2F8] pt-2 dark:border-[#2C2944]">
            <p className="font-semibold text-[#1D1B2B] dark:text-white flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-[#7A68F0]" />
              <span>Asset Credits &amp; Licenses</span>
            </p>
            <ul className="space-y-1 text-[10.5px] leading-relaxed">
              <li>
                • <strong>3D Golden/Bald Eagle Rig:</strong>{' '}
                <code>/models/eagle.glb</code> &amp;{' '}
                <code>/models/eagle-lite.glb</code> — CC0 1.0 Universal Public
                Domain skeletal avian rig (12 articulated nodes, PBR plumage
                atlas, <code>flap</code>, <code>glide</code> &amp;{' '}
                <code>flare</code> animation clips). Compatible with drop-in
                CC0/CC-BY Sketchfab or Quaternius GLB replacements.
              </li>
              <li>
                • <strong>Avian Audio Recordings:</strong>{' '}
                <code>/sounds/eagle-cry.mp3</code> &amp;{' '}
                <code>/sounds/wing-whoosh.mp3</code> — CC0 1.0 Public Domain
                dual-syrinx raptor cry &amp; aerodynamic downstroke whoosh.
              </li>
              <li>
                • <strong>Low-Tier Flight Video:</strong>{' '}
                <code>/videos/eagle-flight.webm</code> (VP9 Alpha) &amp;{' '}
                <code>/videos/eagle-flight-hevc.mp4</code> — CC0 1.0 Public
                Domain pre-rendered 480p 30fps flight loop.
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
