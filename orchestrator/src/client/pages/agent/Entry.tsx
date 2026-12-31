import type { ReactNode } from "react";
import "./agent.css";
import { Doodle } from "./parts";

/** The first page anyone sees: the drawing on the left, one form on the right. */
export function Entry({ children }: { children: ReactNode }) {
  return (
    <main className="ja ja-entry">
      <div className="ja-entry-art">
        <p className="ja-brand">Job</p>
        <img src="/doodles/look.webp" alt="" />
        <p>
          Finds software jobs you can really apply to, and gets each application
          ready. You press Submit.
        </p>
      </div>
      <div className="ja-entry-form">{children}</div>
    </main>
  );
}
