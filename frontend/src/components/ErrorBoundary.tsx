import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("UI error capturado:", error);
  }

  reset = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="m-6 rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-sm">
        <h2 className="font-semibold mb-2 text-destructive">Algo se ha roto al renderizar la UI</h2>
        <pre className="overflow-auto rounded bg-black/40 p-3 text-xs text-foreground/80">
          {this.state.error.message}
        </pre>
        <button
          onClick={this.reset}
          className="mt-3 rounded-md bg-primary px-3 py-1.5 text-primary-foreground text-sm hover:brightness-110"
        >
          Reintentar
        </button>
      </div>
    );
  }
}
