/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Titillium Web"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        rc: {
          bg: '#0a0b0d',
          panel: '#121418',
          panel2: '#181b21',
          line: '#262a33',
          muted: '#8b93a3',
          red: '#e10600',
          yellow: '#ffd400',
          green: '#00d26a',
          blue: '#2f8cff',
          orange: '#ff8a00',
        },
      },
      keyframes: {
        slidein: { '0%': { transform: 'translateX(120%)', opacity: '0' }, '100%': { transform: 'translateX(0)', opacity: '1' } },
        flash: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
      },
      animation: { slidein: 'slidein .35s ease-out', flash: 'flash 1s ease-in-out infinite' },
    },
  },
  plugins: [],
};
