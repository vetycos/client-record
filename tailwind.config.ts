import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        navy: { 50: "#eef3fa", 100: "#d9e3f1", 200: "#b3c6e2", 300: "#7f9cc8", 400: "#4d72aa", 500: "#2c5490", 600: "#1d3f73", 700: "#15305a", 800: "#0f2445", 900: "#0a1a33", 950: "#061122" },
        teal: { 50: "#ecfdf9", 100: "#d0f7ee", 200: "#a4ecdd", 300: "#6cdac8", 400: "#35c0ad", 500: "#14a493", 600: "#0c8478", 700: "#0d6a61", 800: "#0f554f", 900: "#104642" },
      },
      fontFamily: {
        sans: ["Inter", "Segoe UI", "system-ui", "-apple-system", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
