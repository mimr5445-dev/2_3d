import { createRoot } from "react-dom/client";
import "../../src/app/globals.css";
import "./mobile.css";
import App from "./App";
import { installLocalApi } from "./localApi";

// This adapter exists only in the Android entry. The normal Next.js entry does
// not import it, so the web application continues to use its server APIs.
installLocalApi();

const root = document.getElementById("root");
if (!root) throw new Error("UFUQ root element is missing");
createRoot(root).render(<App />);
