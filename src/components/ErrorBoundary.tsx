import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Last-resort recovery screen. Keeps a render error from showing a blank page
 * and offers a safe reload without touching stored shop data.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('APTS CRM render error:', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-xl space-y-4">
          <div>
            <h1 className="text-lg font-semibold">Something went wrong</h1>
            <p className="text-sm text-ink-secondary mt-1">
              Your saved shop data is safe. Reload the page to continue. If the problem repeats,
              share the message below with your administrator.
            </p>
          </div>
          <pre className="rounded-lg border border-line bg-subtle p-3 text-[11px] text-ink-secondary whitespace-pre-wrap break-words">
            {this.state.message || 'Unknown error'}
          </pre>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-white cursor-pointer"
            >
              Reload CRM
            </button>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink cursor-pointer"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
