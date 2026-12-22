import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@fontsource/marcellus/latin-400.css";
import "./style.css";

createRoot(document.getElementById("root")!).render(<App />);
