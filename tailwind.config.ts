import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        sidebar: 'rgb(var(--ef-sidebar-rgb) / <alpha-value>)',
        main: 'rgb(var(--ef-main-rgb) / <alpha-value>)',
        canvas: 'rgb(var(--ef-canvas-rgb) / <alpha-value>)',
        elevated: 'rgb(var(--ef-elevated-rgb) / <alpha-value>)',
        'elevated-hover': 'rgb(var(--ef-elevated-hover-rgb) / <alpha-value>)',
        border: 'rgb(var(--ef-border-rgb) / <alpha-value>)',
        accent: {
          purple: 'rgb(var(--ef-accent-purple-rgb) / <alpha-value>)',
          pink: 'rgb(var(--ef-accent-pink-rgb) / <alpha-value>)',
        },
        content: {
          primary: 'rgb(var(--ef-text-primary-rgb) / <alpha-value>)',
          secondary: 'rgb(var(--ef-text-secondary-rgb) / <alpha-value>)',
          muted: 'rgb(var(--ef-text-muted-rgb) / <alpha-value>)',
        },
        status: {
          success: 'rgb(var(--ef-success-rgb) / <alpha-value>)',
          warning: 'rgb(var(--ef-warning-rgb) / <alpha-value>)',
          error: 'rgb(var(--ef-error-rgb) / <alpha-value>)',
        },
      },
      borderRadius: {
        control: '8px',
        card: '12px',
        node: '14px',
        panel: '16px',
      },
      fontSize: { xs: ['0.857rem','1.25rem'], sm: ['0.93rem','1.4rem'] },
      fontFamily: {
        sans: [
          'Segoe UI Variable Text',
          'Segoe UI',
          'Inter',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
        mono: ['Cascadia Code', 'Consolas', 'ui-monospace', 'monospace'],
      },
      transitionDuration: {
        fast: '120ms',
        normal: '160ms',
      },
    },
  },
  plugins: [],
};

export default config;
