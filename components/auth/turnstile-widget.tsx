'use client';

import * as React from 'react';
import { ShieldCheck, RefreshCw } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          size?: 'normal' | 'compact';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  onVerify: (token: string | null) => void;
  actionKey?: string;
}

const DEFAULT_TEST_SITE_KEY = '1x00000000000000000000AA';

export function TurnstileWidget({ onVerify, actionKey }: TurnstileWidgetProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const widgetIdRef = React.useRef<string | null>(null);
  const onVerifyRef = React.useRef(onVerify);
  const [verified, setVerified] = React.useState(false);
  const [loadFailed, setLoadFailed] = React.useState(false);

  React.useEffect(() => {
    onVerifyRef.current = onVerify;
  }, [onVerify]);

  const siteKey =
    (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim() || DEFAULT_TEST_SITE_KEY;

  const renderWidget = React.useCallback(() => {
    if (!containerRef.current || !window.turnstile) return;
    try {
      if (widgetIdRef.current) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
      containerRef.current.replaceChildren();
      const id = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'auto',
        size: 'normal',
        callback: (token: string) => {
          setVerified(true);
          onVerifyRef.current(token);
        },
        'expired-callback': () => {
          setVerified(false);
          onVerifyRef.current(null);
        },
        'error-callback': () => {
          setLoadFailed(true);
        },
      });
      widgetIdRef.current = id;
    } catch {
      setLoadFailed(true);
    }
  }, [siteKey]);

  React.useEffect(() => {
    queueMicrotask(() => {
      setVerified(false);
      setLoadFailed(false);
      onVerifyRef.current(null);
    });

    if (typeof window === 'undefined') return;

    if (window.turnstile) {
      queueMicrotask(() => {
        renderWidget();
      });
      return () => {
        if (widgetIdRef.current && window.turnstile) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore cleanup errors
          }
          widgetIdRef.current = null;
        }
      };
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-silica-turnstile="true"]'
    );

    const handleLoad = () => {
      renderWidget();
    };
    const handleError = () => {
      setLoadFailed(true);
    };

    if (existingScript) {
      existingScript.addEventListener('load', handleLoad);
      existingScript.addEventListener('error', handleError);
      return () => {
        existingScript.removeEventListener('load', handleLoad);
        existingScript.removeEventListener('error', handleError);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.silicaTurnstile = 'true';
    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);
    document.head.appendChild(script);

    return () => {
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [renderWidget, actionKey]);

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[#ECEAF7] bg-[#FAF9FF] p-2.5 dark:border-[#2B2840] dark:bg-[#191727]">
      <div className="mb-1.5 flex w-full items-center justify-between px-1 text-[0.6875rem] font-semibold text-[#5E587A] dark:text-[#BDB7DC]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#D9F99D]" />
          <span>Smart Security Verification</span>
        </span>
        {verified && (
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.625rem] font-bold text-emerald-700 dark:text-emerald-300">
            Verified
          </span>
        )}
      </div>

      <div
        ref={containerRef}
        className="flex min-h-[4.0625rem] w-full items-center justify-center overflow-hidden"
      />

      {loadFailed && (
        <div className="mt-1 flex w-full items-center justify-between rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[0.6875rem] text-amber-800 dark:text-amber-200">
          <span>Security check blocked by network or adblocker.</span>
          <button
            type="button"
            onClick={() => {
              setLoadFailed(false);
              renderWidget();
            }}
            className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry</span>
          </button>
        </div>
      )}
    </div>
  );
}
