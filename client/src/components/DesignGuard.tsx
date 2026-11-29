import { Component, type ReactNode } from "react";
/** Shows why the design failed (stage + message) instead of a blank area, so a phone screenshot says what broke. */
export class DesignGuard extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: String((e as Error)?.stack ?? e).split("\n").slice(0, 3).join(" | ").slice(0, 300) }; }
  render() {
    if (this.state.err) return <p role="alert" data-testid="design-error" className="rounded-xl p-3 bg-amber-200 text-black text-sm break-words">{`The design step crashed after the tooth reading. Reason: ${this.state.err}`}</p>;
    return this.props.children;
  }
}
