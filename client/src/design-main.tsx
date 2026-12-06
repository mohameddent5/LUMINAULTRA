import { createRoot } from "react-dom/client";
import DesignPage from "./pages/design-page";
import "./index.css";

/**
 * The design page's own entry point. Deliberately not `main.tsx`: that one mounts the clinic shell, which boots a data
 * loader against /api/data and gates the app behind a clinic session. This page needs none of it - it reads a frame in
 * the tab, measures locally, and its only stored data is the fixture bundled with it. Keeping the two entries apart is
 * what makes the privacy claim true rather than aspirational: a page that cannot call the API cannot leak a photograph
 * to it.
 */
createRoot(document.getElementById("root")!).render(<DesignPage />);
