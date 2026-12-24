import type { ReactNode } from "react";

/** The plain frame for a page that has nothing to draw yet: loading, or no match data on this machine. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <header className="top">
        <span className="wordmark">Presnap</span>
      </header>
      <main id="main">{children}</main>
    </div>
  );
}
