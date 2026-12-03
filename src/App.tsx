import { useState, useEffect } from "react";
import ReviewWorkspace from "./components/review/ReviewWorkspace";
import SoloStudioWorkspace from "./components/studio/SoloStudioWorkspace";
import CompanionDeck from "./components/companion/CompanionDeck";
import { useHotkeys } from "./hooks/useHotkeys";
import { useRecording } from "./store/useRecording";
import { useTheme } from "./store/useTheme";

export default function App() {
  const [isCompanion, setIsCompanion] = useState(() => {
    return (
      window.location.hash.includes("companion") ||
      window.location.search.includes("mode=companion")
    );
  });

  useEffect(() => {
    const checkMode = () => {
      setIsCompanion(
        window.location.hash.includes("companion") ||
        window.location.search.includes("mode=companion")
      );
    };
    window.addEventListener("hashchange", checkMode);
    window.addEventListener("popstate", checkMode);
    return () => {
      window.removeEventListener("hashchange", checkMode);
      window.removeEventListener("popstate", checkMode);
    };
  }, []);

  useHotkeys();
  const { state } = useRecording();
  const { preference } = useTheme();

  // Apply theme
  useEffect(() => {
    const apply = (dark: boolean) => {
      document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
      document.documentElement.classList.toggle("dark", dark);
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) {
        meta.setAttribute("content", preference === "system" ? "light dark" : (dark ? "dark" : "light"));
      }
    };
    if (preference === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      apply(mq.matches);
      const fn = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener("change", fn);
      return () => mq.removeEventListener("change", fn);
    }
    apply(preference === "dark");
  }, [preference]);

  if (isCompanion) {
    return <CompanionDeck />;
  }

  return (
    <div className="app-root w-screen h-screen overflow-hidden bg-[var(--g0)]">
      {state === "reviewing" ? (
        <ReviewWorkspace />
      ) : (
        <SoloStudioWorkspace />
      )}
    </div>
  );
}



