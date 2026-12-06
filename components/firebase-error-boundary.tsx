'use client';

import React from 'react';
import { ShieldAlert, RefreshCw } from 'lucide-react';
import type { FirestoreErrorInfo } from '@/lib/firebase/client';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  firestoreInfo: FirestoreErrorInfo | null;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      firestoreInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let parsed: FirestoreErrorInfo | null = null;
    try {
      const candidate = JSON.parse(error.message);
      if (candidate && typeof candidate === 'object' && 'operationType' in candidate) {
        parsed = candidate as FirestoreErrorInfo;
      }
    } catch {
      // Not a structured Firestore error JSON string
    }

    return {
      hasError: true,
      errorMessage: parsed?.error || error.message || 'An unexpected error occurred.',
      firestoreInfo: parsed,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Silica ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '', firestoreInfo: null });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const isPermissionError =
        this.state.errorMessage.toLowerCase().includes('permission') ||
        this.state.errorMessage.toLowerCase().includes('insufficient');

      return (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#ECEEFF] p-4 dark:bg-[#0C0C14]">
          <div className="w-full max-w-md rounded-3xl border border-[#E5E2F5] bg-white p-6 text-center shadow-[0_24px_60px_-20px_rgba(44,39,88,0.18)] dark:border-[#26253A] dark:bg-[#151520]">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-[#1D1B2B] dark:text-white">
              {isPermissionError ? 'Access Restricted' : 'Something Went Wrong'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#6B6687] dark:text-[#A8A3C2]">
              {isPermissionError
                ? 'Your current session does not have permission to access this conversation or resource. Please sign in again or reload.'
                : this.state.errorMessage}
            </p>
            {this.state.firestoreInfo?.path && (
              <p className="mt-2 rounded-lg bg-[#F5F4FC] px-2.5 py-1 font-mono text-[0.6875rem] text-[#5B5578] dark:bg-[#1E1D2D] dark:text-[#A4A0BC]">
                {this.state.firestoreInfo.operationType.toUpperCase()} &middot;{' '}
                {this.state.firestoreInfo.path}
              </p>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#252336] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#37334F] dark:bg-[#7A68F0] dark:hover:bg-[#6A57E6]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload Silica</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
