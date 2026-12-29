import { Component } from 'react';
import type { ReactNode } from 'react';

/** If one page throws while drawing, show a note on that page instead of blanking the whole app. */
// Give it key={page} so moving to another page starts fresh.
export class PageBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="b-empty">
        <p>This page hit a snag and couldn’t be drawn.</p>
        <p className="muted small"><code>{this.state.error.message}</code></p>
        <button className="btn" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
