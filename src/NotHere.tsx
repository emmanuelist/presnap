import { Nav } from "./nav";
import "./table/table.css";

/** An address the demo doesn't hold: a short, kind page, never an empty screen. */
export function NotHere() {
  return (
    <div className="tb not-here" data-ready="1">
      <Nav here={null} />
      <main className="nh-box">
        <h1>That page isn't in this demo.</h1>
        <p>The demo has our opening match, every round Cloud9 defended, and the nights before Cloud9's matches. The full version runs on a machine with the official match data.</p>
        <a className="tb-btn is-primary" href="/">Start at the beginning</a>
      </main>
    </div>
  );
}
