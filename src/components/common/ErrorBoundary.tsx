import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[OCDEC ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B110F] text-[#1C1917] dark:text-[#FAF8F5] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#131C19] border border-[#E6E0D6] dark:border-white/12 p-6 space-y-4 shadow-xl text-center">
            <h1 className="font-serif-display text-2xl">Something went wrong</h1>
            <p className="text-xs text-[#6E675F] dark:text-[#A8A29E] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] text-xs font-semibold"
            >
              Reload OCDEC
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
