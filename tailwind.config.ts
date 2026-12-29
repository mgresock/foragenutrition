import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#090a0a",
        surface: "#191b1b",
        card: "#111313",
        border: "#282b2a",
        "border-bright": "#484d49",
        lime: { DEFAULT: "#b6e59c", dim: "#95cf77", glow: "#caf5b3" },
        amber: { app: "#edc087", dim: "#eeb473" },
        cyan: { app: "#9ac7e3", dim: "#87b7d5" },
        text: { primary: "#f3f5f1", secondary: "#c7cbc6", muted: "#9ea39f" },
        red: { 300:"#ffa190",400:"#ff9386",500:"#e66658" },
        orange: { 300:"#ffc487",400:"#f5ae75" },
        emerald:{400:"#92d7aa"},purple:{400:"#c0a8dc"},violet:{400:"#baa4e6"},
        yellow:{400:"#efc883"},pink:{400:"#f090af"},
      },
      fontFamily: {
        display: ["DM Sans Variable","system-ui","sans-serif"],
        body: ["DM Sans Variable","system-ui","sans-serif"],
        mono: ["DM Sans Variable","system-ui","sans-serif"],
        serif: ["Newsreader Variable","Georgia","serif"],
      },
      // Slightly softened corners — small radius on panels/buttons/inputs,
      // `full` restored to circular for avatars, dots, spinners, FAB.
      borderRadius: {
        none: "0",
        sm:   "3px",
        DEFAULT: "4px",
        md:   "5px",
        lg:   "6px",
        xl:   "12px",
        "2xl": "18px",
        "3xl": "22px",
        full: "9999px",
      },
      backgroundImage: {
        "grid-subtle":
          "linear-gradient(rgba(44,44,46,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(44,44,46,0.35) 1px, transparent 1px)",
        "radial-lime":
          "radial-gradient(circle at 50% 50%, rgba(52,199,89,0.07) 0%, transparent 70%)",
      },
      backgroundSize: { grid: "40px 40px" },
      animation: {
        "pulse-slow": "pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        float:        "float 6s ease-in-out infinite",
        "slide-up":   "slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1)",
        "fade-in":    "fadeIn 0.4s ease-out",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%":       { transform: "translateY(-12px)" },
        },
        slideUp: {
          "0%":   { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        fadeIn: {
          "0%":   { opacity: "0" },
          "100%": { opacity: "1" },
        },
      },
      boxShadow: {
        "lime-glow": "none",
        "lime-sm": "none",
        card:         "none",
        "card-hover": "none",
      },
    },
  },
  plugins: [],
};

export default config;
