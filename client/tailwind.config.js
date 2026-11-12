/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // ---- The brand palette -------------------------------------------------------------
        regal: '#01427a', // Regal Blue: depth, tints, filled secondary actions
        cerulean: '#01b3ef', // Cerulean: primary actions, links, active states
        malibu: '#6dcffb', // Malibu: highlights, hover, success and info text
        cerise: '#e14177', // Cerise Red: errors and destructive actions
        chalice: '#afafaf', // Silver Chalice: secondary text
        dove: '#6c6c6c', // Dove Gray: decorative strokes and disabled text
        smoke: '#0c0c0d', // Woodsmoke: page background, text on Cerulean
        // (white is Tailwind's own `white`: #ffffff)

        // ---- Shades derived from the palette (blends, so the UI never leaves it) -------------
        sunken: '#0b0f12', // inputs, code boxes: Woodsmoke + 5% Regal Blue
        panel: '#151b21', // cards and panels: Woodsmoke + 10% Regal Blue + 4% white
        'panel-hover': '#1c2228', // panel on hover
        raised: '#21262d', // buttons and chips on a panel
        line: '#32353a', // borders: panel base + 40% Dove Gray
        'line-strong': '#45484a', // stronger borders and dividers
        muted: '#919191', // small hint text: Dove Gray leaning to Silver Chalice (5.97:1 on panel)
        'cerise-soft': '#ec84a7' // error text on a dark surface: Cerise Red + 35% white
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['Fira Code', 'Courier New', 'monospace']
      }
    }
  },
  plugins: []
};
