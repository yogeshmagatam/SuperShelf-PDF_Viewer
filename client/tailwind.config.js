/** @type {import('tailwindcss').Config} */

// Semantic theme colors read CSS variables (see src/styles/index.css) so one class works in both the
// light theme (default) and the dark scope (.theme-dark, used by the PDF viewer). The "alpha" form
// keeps opacity modifiers such as bg-panel/60 working.
const themed = name => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // ---- The brand palette (fixed colors) ------------------------------------------------
        regal: '#01427a', // Regal Blue: links, headings, primary buttons (light theme)
        cerulean: '#01b3ef', // Cerulean: accents, shapes, focus rings, primary buttons (dark scope)
        malibu: '#6dcffb', // Malibu: highlights and tints
        cerise: '#e14177', // Cerise Red: call-to-action and destructive buttons
        chalice: '#afafaf', // Silver Chalice
        dove: '#6c6c6c', // Dove Gray
        smoke: '#0c0c0d', // Woodsmoke
        // (white is Tailwind's own `white`: #ffffff)

        // ---- Theme colors (change with the theme) --------------------------------------------
        canvas: themed('canvas'), // page background
        panel: themed('panel'), // cards and panels
        'panel-hover': themed('panel-hover'),
        sunken: themed('sunken'), // inputs, code boxes
        raised: themed('raised'), // chips and secondary buttons
        line: themed('line'), // borders
        'line-strong': themed('line-strong'),
        ink: themed('ink'), // primary text
        body: themed('body'), // secondary text
        muted: themed('muted'), // hints and placeholders
        link: themed('link'), // links and accent text
        'link-hover': themed('link-hover'),
        danger: themed('danger'), // error text
        primary: themed('primary'), // filled primary buttons
        'on-primary': themed('on-primary'), // text on a primary button
        'primary-hover': themed('primary-hover')
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['Fira Code', 'Courier New', 'monospace']
      }
    }
  },
  plugins: []
};
