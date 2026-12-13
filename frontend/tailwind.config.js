/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        // Netral untuk teks, latar, dan garis. Satu warna brand (biru) sebagai aksen.
        ink: {
          50: '#FAFAF9', 100: '#F3F3F1', 200: '#E6E6E3', 300: '#D2D3CF', 400: '#A4A7AD',
          500: '#71767F', 700: '#34373D', 800: '#1C1E22', 900: '#0C0D0F',
        },
        brand: {
          50: '#EFF6FF', 100: '#DBEAFE', 200: '#BFDBFE', 300: '#93C5FD', 400: '#60A5FA',
          500: '#3B82F6', 600: '#2563EB', 700: '#1D4ED8', 800: '#1E40AF', 900: '#1E3A8A', 950: '#172554',
        },
        accent: { 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706' },
      },
      letterSpacing: { tightest: '-0.045em' },
      boxShadow: {
        soft: '0 1px 0 rgba(12,13,15,.04), 0 12px 28px -18px rgba(12,13,15,.22)',
        lift: '0 1px 0 rgba(12,13,15,.04), 0 24px 48px -28px rgba(12,13,15,.32)',
        glow: 'none',
      },
      transitionTimingFunction: { out: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    },
  },
  plugins: [],
};
