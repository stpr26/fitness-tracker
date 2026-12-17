/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['Cairo', 'system-ui', 'sans-serif'] },
      colors: {
        brand: { 50: '#eef8f5', 100: '#d5eee6', 200: '#abdccd', 300: '#78c4ae', 400: '#48a68d', 500: '#2f8a73', 600: '#246f5d', 700: '#1f594c', 800: '#1b483f', 900: '#183c35' },
      },
    },
  },
  plugins: [],
};
