import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import DesignPreview from "./DesignPreview";
import NativePreviewCheck from "./NativePreviewCheck";
import PrompterWindow from "./components/teleprompter/PrompterWindow";

// Dev-only verification routes, both deleted once Phase 3's real screen 02
// lands: ?design-preview (Phase 0b primitive gallery, any browser) and
// ?native-preview (Phase 1 libobs pipeline — needs a real Tauri window).
const params = new URLSearchParams(window.location.search);
const showDesignPreview = params.has("design-preview");
const showNativePreview = params.has("native-preview");
// The always-on-top teleprompter window (open_prompter_window loads index.html?view=prompter).
const showPrompter = params.get("view") === "prompter";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {showPrompter ? (
      <PrompterWindow />
    ) : showNativePreview ? (
      <NativePreviewCheck />
    ) : showDesignPreview ? (
      <DesignPreview />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
