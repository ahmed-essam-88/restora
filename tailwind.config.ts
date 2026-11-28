import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#fdf4ee", 100: "#fbe6d3", 200: "#f6c9a5", 300: "#f0a46c", 400: "#e97d3a", 500: "#e0601b", 600: "#c94a14", 700: "#a63913", 800: "#862f16", 900: "#6c2815" },
        cream: "#fffaf3",
        ink: "#2a1d15",
      },
      fontFamily: { display: ["Georgia", "Cambria", "'Times New Roman'", "serif"], sans: ["system-ui", "-apple-system", "'Segoe UI'", "Roboto", "sans-serif"] },
    },
  },
  plugins: [],
};
export default config;
