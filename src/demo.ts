// The online demo (npm run build:demo) holds a small part of the data: the opening match, every round
// Cloud9 defended, and the nights before Cloud9's matches. One switch tells the app it is the demo.
export const DEMO = import.meta.env.VITE_DEMO === "1";

/** What the demo index adds: the full library's size, for the words around it. */
export interface DemoInfo { full: { drills: number; call: number; stay: number; sessions: number }; focus: number; opener: string; focusName: string }
