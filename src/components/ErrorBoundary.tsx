import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F0E6] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2D9C5] rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[#111A16]">
              Something went wrong
            </h2>
            <p className="mt-2 text-sm text-[#4A5D54] leading-relaxed">
              The POS encountered an unexpected error. Please reload to resume
              operations.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1E4636] hover:bg-[#153327] text-[#E8C33A] text-sm font-semibold transition-colors"
            >
              Reload Register
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
