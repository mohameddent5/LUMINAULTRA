import { Component, type ReactNode } from "react";
/** Shows why the design failed (stage + message) instead of a blank area, so a phone screenshot says what broke. */
export class DesignGuard extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: String((e as Error)?.stack ?? e).split("\n").slice(0, 3).join(" | ").slice(0, 300) }; }
  render() {
    // A clinician reads one plain sentence; the exception and its stack go to the console for whoever debugs it.
    if (this.state.err) console.error("design step failed:", this.state.err);
    if (this.state.err) return <p role="alert" data-testid="design-error" className="rounded-xl p-3 bg-amber-200 text-black text-sm break-words">The design step could not finish on this photo. Nothing on this step is a measurement. Reload and try again, or use another photo.</p>;
    return this.props.children;
  }
}
