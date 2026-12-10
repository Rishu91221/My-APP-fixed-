/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: '#0B0F17',
          surface: '#111827',
          panel: '#131B2A',
          elevated: '#1A253A',
          border: '#1E293B',
          borderBright: '#334155',
          text: '#F1F5F9',
          muted: '#94A3B8',
          dim: '#64748B',
          accent: '#38BDF8',
          success: '#22C55E',
          warning: '#F59E0B',
          danger: '#F43F5E',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        mono: [
          '"JetBrains Mono"',
          '"Fira Code"',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      boxShadow: {
        console: '0 10px 30px -10px rgba(0, 0, 0, 0.7)',
        glowSky: '0 0 0 1px rgba(56, 189, 248, 0.35), 0 0 20px rgba(56, 189, 248, 0.12)',
      },
      keyframes: {
        pulseLive: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(0.88)' },
        },
        scanline: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100%)' },
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        pulseLive: 'pulseLive 1.8s ease-in-out infinite',
        scanline: 'scanline 6s linear infinite',
        fadeInUp: 'fadeInUp 0.2s ease-out forwards',
      },
    },
  },
  plugins: [],
};
