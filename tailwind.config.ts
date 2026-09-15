import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eaf1fb",
          100: "#dce3ee",
          400: "#3f7fd1",
          500: "#1256ad",
          600: "#0e4a94",
          700: "#08356f",
          900: "#08356f",
        },
      },
    },
  },
  plugins: [],
};
export default config;
