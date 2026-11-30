/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      // Colors come from the CSS tokens in src/shared/styles/tokens.css
      // (the single source of truth). Use var(--...) rather than duplicating
      // the palette here.
      fontSize: {
        '2xs': ['11px', { lineHeight: '1.3' }],
        xs:    ['12px', { lineHeight: '1.4' }],
        sm:    ['13px', { lineHeight: '1.5' }],
        base:  ['14px', { lineHeight: '1.5' }],
        lg:    ['16px', { lineHeight: '1.4' }],
        xl:    ['18px', { lineHeight: '1.3' }],
        '2xl': ['22px', { lineHeight: '1.2' }],
        '3xl': ['28px', { lineHeight: '1.1' }],
      },
      height: {
        topbar: '48px',
      },
      boxShadow: {
        card: '0 4px 12px rgba(0,0,0,0.15)',
        pop:  '0 8px 24px rgba(0,0,0,0.25)',
      },
      transitionDuration: {
        fast: '100ms',
        DEFAULT: '150ms',
      },
    },
  },
  plugins: [],
}
