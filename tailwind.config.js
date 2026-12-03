/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        // Studio Precision instrument palette tokens (dynamically bound to CSS variables)
        g0: "var(--g0)",
        g1: "var(--g1)",
        g2: "var(--g2)",
        g3: "var(--g3)",
        ln: "var(--ln)",
        ln2: "var(--ln2)",
        t0: "var(--t0)",
        t1: "var(--t1)",
        t2: "var(--t2)",
        t3: "var(--t3)",
        tally: "var(--tally)",
        "tally-wash": "var(--tally-wash)",
        "tally-line": "var(--tally-line)",
        armed: "var(--armed)",
        "armed-wash": "var(--armed-wash)",
        "armed-line": "var(--armed-line)",
        good: "var(--good)",
        "good-wash": "var(--good-wash)",
        "good-line": "var(--good-line)",
        sel: "var(--sel)",
        "sel-w": "var(--sel-w)",
        "sel-l": "var(--sel-l)",
        "on-sel": "var(--on-sel)",
        "on-good": "var(--on-good)",
        "on-tally": "var(--on-tally)",
      },
      fontFamily: {
        ui: ["Saira", "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
        panel: ["Saira Condensed", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["Inter", "Geist", "Saira", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      keyframes: {
        fadeIn: { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "translateY(0)" } },
      },
      animation: {
        fadeIn: "fadeIn 0.15s ease-out both",
      },
      borderRadius: {
        DEFAULT: "var(--r-sm)",
        sm: "var(--r-sm)",
        md: "var(--r)",
        lg: "var(--r-lg)",
        xl: "var(--r-xl)",
        "2xl": "var(--r-2xl)",
        full: "9999px",
      },
    }
  },
  plugins: []
}
