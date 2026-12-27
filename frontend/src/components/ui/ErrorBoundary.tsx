import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  onRetry?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    this.props.onError?.(error, errorInfo);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onRetry?.();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div role="alert" className="mx-auto flex max-w-lg flex-col items-center px-5 py-24 text-center">
          <h1 className="text-[2.1rem]">Something went wrong</h1>
          <p className="mb-6 mt-3 text-lg text-muted">This page stopped working. Try again, or tell us on the support page if it keeps happening.</p>
          <button type="button" onClick={this.handleRetry} className="btn btn-main">Try again</button>
          {this.state.error && (
            <details className="mt-8 w-full text-left text-sm text-muted">
              <summary className="cursor-pointer">Details</summary>
              <pre className="mt-2 max-h-32 overflow-auto rounded-lg border border-line bg-card p-3">{this.state.error.message}</pre>
            </details>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}
