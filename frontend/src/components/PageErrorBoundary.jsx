import { Component } from "react";
import { useLocation } from "react-router-dom";
import { CircleAlert } from "lucide-react";

// WC-15 rectification: an unexpected response must never leave the whole application blank. A page that fails to
// render shows a plain explanation with recovery actions; the boundary resets when the user navigates elsewhere.
// It never remounts its children on navigation: that would discard focus and component state (for example the
// arrow-key focus in tabs that update the query string).
class Boundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error) {
    console.error("Page render failed", error);
  }
  componentDidUpdate(previous) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="mx-auto max-w-screen-2xl p-4 sm:p-6">
      <section className="ds-page-notice" data-kind="error" role="alert" aria-labelledby="page-error-title">
        <span className="ds-page-notice-icon" aria-hidden="true"><CircleAlert size={28} /></span>
        <h1 id="page-error-title">This page could not be displayed</h1>
        <p>Something in the information for this page was not in the expected form. Your data has not been changed.
          Reload to try again; if it happens again, contact support with the page address.</p>
        <div className="ds-page-notice-actions">
          <button type="button" className="ds-button" data-variant="primary" onClick={() => window.location.reload()}>Reload Page</button>
          <button type="button" className="ds-button" data-variant="secondary" onClick={() => window.history.back()}>Go Back</button>
        </div>
      </section>
    </main>;
  }
}

export default function PageErrorBoundary({ children }) {
  const location = useLocation();
  return <Boundary resetKey={location.pathname + location.search}>{children}</Boundary>;
}
