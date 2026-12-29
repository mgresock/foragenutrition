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
        canvas: "#faf9f4",
        surface: "#f2f3eb",
        card: "#fffefa",
        border: "#dfE3d9",
        "border-bright": "#acb8ae",
        lime: { DEFAULT: "#185844", dim: "#113b2d", glow: "#0e4231" },
        amber: { app: "#ab4b27", dim: "#8d3918" },
        cyan: { app: "#246480", dim: "#124962" },
        text: { primary: "#19372c", secondary: "#465c53", muted: "#60716a" },
        red: { 300:"#9a2f1f",400:"#b33825",500:"#ae3728" },
        orange: { 300:"#a64122",400:"#b84f22" },
        emerald:{400:"#25765c"},purple:{400:"#735184"},violet:{400:"#685080"},
        yellow:{400:"#885414"},pink:{400:"#a53056"},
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
