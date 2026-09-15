import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f0f9f6",
          100: "#d9efe6",
          400: "#3fa787",
          500: "#2c8a6d",
          600: "#217056",
          700: "#1c5c47",
        },
      },
    },
  },
  plugins: [],
};
export default config;
