import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { migrateProfileAges } from "./childAge";

// Older profiles stored an age band ("7–8 years"); move them to an age plus the date it was set.
migrateProfileAges();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
