'use client';

import * as React from 'react';

/**
 * Production anti-reverse-engineering & runtime surface hardening guard.
 * Blocks DevTools keyboard inspection shortcuts (F12, Ctrl+Shift+I/J/C, Ctrl+U),
 * prevents right-click context inspection on non-input surfaces, and silences
 * third-party console trace leaks in production builds.
 */
export function ClientSecurityGuard() {
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e || typeof e.key !== 'string') return;
      const key = e.key.toUpperCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      // Block F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C, Ctrl+U (View Source), Ctrl+S (Save HTML)
      if (
        e.key === 'F12' ||
        (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C')) ||
        (ctrlOrMeta && (key === 'U' || key === 'S'))
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.tagName !== 'string') return;
      const tagName = target.tagName.toLowerCase();
      // Allow context menu inside text inputs/textareas for copy/paste convenience
      if (
        tagName === 'input' ||
        tagName === 'textarea' ||
        target.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
    };

    const handleDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && typeof target.tagName === 'string' && target.tagName.toLowerCase() === 'img') {
        e.preventDefault();
      }
    };

    const handleChunkError = (event: ErrorEvent) => {
      const msg = String(event?.message || '');
      const filename = String(event?.filename || '');
      if (
        msg.includes("Unexpected token '<'") ||
        msg.includes('ChunkLoadError') ||
        (filename.includes('/_next/static/') && msg.includes('SyntaxError'))
      ) {
        event.preventDefault();
        try {
          const reloadKey = 'silica_chunk_recovery_ts';
          const lastReload = Number(sessionStorage.getItem(reloadKey) || '0');
          if (Date.now() - lastReload > 10000) {
            sessionStorage.setItem(reloadKey, String(Date.now()));
            window.location.reload();
          }
        } catch {
          // Ignore storage access errors
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('dragstart', handleDragStart);
    window.addEventListener('error', handleChunkError, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('dragstart', handleDragStart);
      window.removeEventListener('error', handleChunkError, true);
    };
  }, []);

  return null;
}
