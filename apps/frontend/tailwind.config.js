/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  // Toggling the `dark` class on <html> switches every color below at once —
  // see applyTelegramColorScheme() in src/lib/telegram.ts. Actual hex values
  // live as CSS custom properties in src/styles/index.css, not here, so the
  // same token works in both themes without a `dark:` variant on every class.
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bg: "rgb(var(--color-bg) / <alpha-value>)",
        surface: {
          DEFAULT: "rgb(var(--color-surface) / <alpha-value>)",
          hover: "rgb(var(--color-surface-hover) / <alpha-value>)",
        },
        border: {
          DEFAULT: "rgb(var(--color-border) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--color-ink) / <alpha-value>)",
          muted: "rgb(var(--color-ink-muted) / <alpha-value>)",
          faint: "rgb(var(--color-ink-faint) / <alpha-value>)",
          body: "rgb(var(--color-ink-body) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--color-accent) / <alpha-value>)",
          hover: "rgb(var(--color-accent-hover) / <alpha-value>)",
          soft: "rgb(var(--color-accent-soft) / <alpha-value>)",
          "soft-text": "rgb(var(--color-accent-soft-text) / <alpha-value>)",
          "soft-border": "rgb(var(--color-accent-soft-border) / <alpha-value>)",
        },
        partner: {
          DEFAULT: "rgb(var(--color-partner) / <alpha-value>)",
          soft: "rgb(var(--color-partner-soft) / <alpha-value>)",
          "soft-text": "rgb(var(--color-partner-soft-text) / <alpha-value>)",
        },
        girl: {
          DEFAULT: "rgb(var(--color-girl) / <alpha-value>)",
          soft: "rgb(var(--color-girl-soft) / <alpha-value>)",
          "soft-text": "rgb(var(--color-girl-soft-text) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "'Segoe UI'",
          "Roboto",
          "sans-serif",
        ],
        display: ["'Baloo 2'", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.25rem",
      },
    },
  },
  plugins: [],
};
