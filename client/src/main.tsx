import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";
import { applyTheme, initialTheme } from "./lib/theme";

applyTheme(initialTheme(), localStorage.getItem("studioHc") === "1");

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD && !import.meta.env.VITE_STATIC) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* offline install is optional */
    });
  });
}
