import type { Config } from 'tailwindcss';

// Rhody Cup brand tokens per the brand doc. Keep this file as the single
// source of truth for color + type; do not inline hex codes elsewhere.
const config: Config = {
  content: ['./src/**/*.{ts,tsx,css}'],
  theme: {
    extend: {
      colors: {
        navy: '#0F1E4B',
        'navy-2': '#142676',
        gold: '#E8B83A',
        aqua: '#7FB8C9',
        cream: '#F6EDDC',
        paper: '#F3EADB',
        ink: '#0B1433',
      },
      fontFamily: {
        display: ['var(--font-display)', 'serif'],
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      maxWidth: {
        wrap: '1240px',
      },
      spacing: {
        'section-y': '120px',
        'section-y-md': '80px',
      },
      borderRadius: {
        panel: '24px',
        card: '20px',
        pill: '12px',
      },
      letterSpacing: {
        label: '0.2em', // for mono UPPERCASE labels
        display: '-0.02em', // for Instrument Serif headlines
      },
      lineHeight: {
        display: '0.95',
      },
    },
  },
  plugins: [],
};

export default config;
