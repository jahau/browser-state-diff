import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { inspectedPage } from "./page.ts";
import "./styles.css";

document.documentElement.dataset.theme =
  chrome.devtools.panels.themeName === "dark" ? "dark" : "light";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App page={inspectedPage} />
    </StrictMode>,
  );
}
