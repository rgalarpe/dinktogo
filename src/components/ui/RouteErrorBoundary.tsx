import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  routeName?: string;
}

interface State {
  hasError: boolean;
}

export class RouteErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Intentionally avoid logging sensitive user data to console in production
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <section className="brutal-card" role="alert" aria-live="assertive">
          <div className="brutal-card-header">
            <h2>Something went wrong</h2>
            <span className="brutal-badge brutal-badge--tertiary">
              {this.props.routeName ?? 'VIEW ERROR'}
            </span>
          </div>
          <p>
            This screen ran into an unexpected error. Your booking data is safe—try reloading this
            section or heading back to the home page.
          </p>
          <div>
            <button
              type="button"
              className="brutal-btn brutal-btn--primary"
              onClick={this.handleReset}
            >
              Try Again
            </button>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
