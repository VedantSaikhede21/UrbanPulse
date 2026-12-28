/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // The whole site uses one family: forest, sage and pink, on sage white.
      // Names say what the color is for. No other hue belongs in the interface.
      colors: {
        paper: '#f3f6ef', // page background
        card: '#fbfcf8', // raised surfaces and fields
        ink: '#08231a', // text, also on pink
        muted: '#3f5f50', // secondary text
        forest: '#0b5a3c', // links, done, main surfaces
        sage: '#9db79a', // bars, quiet fills
        line: '#cfdac8', // hairlines
        pink: '#f2709c', // what to press, what is late
        petal: '#ff8fb2', // the pink, on forest and on hover
        mist: '#c6d6c0', // secondary text on forest
        leaf: '#e7efe2', // tiles and fields in the resident app
      },
      fontFamily: {
        // The resident app sets both to a wide Anek, see `.app` in index.css.
        sans: ['var(--text-font)', 'system-ui', 'sans-serif'],
        display: ['var(--title-font)', 'Georgia', 'serif'],
      },
      fontSize: {
        sm: ['0.9375rem', '1.4'],
        base: ['1.0625rem', '1.45'],
        lg: ['1.1875rem', '1.4'],
        xl: ['1.375rem', '1.25'],
      },
      borderRadius: { md: '8px', lg: '10px', xl: '14px', '2xl': '20px' },
      boxShadow: {
        float: '0 30px 60px -30px rgb(8 35 26 / 0.6)',
      },
      transitionTimingFunction: { out: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
      keyframes: {
        'fade-in': { from: { opacity: '0' } },
        rise: { from: { opacity: '0', transform: 'translateY(10px)' } },
        wait: { to: { opacity: '0.45' } },
        ping2: { to: { transform: 'scale(2.6)', opacity: '0' } },
      },
      animation: {
        'fade-in': 'fade-in 0.2s ease-out',
        rise: 'rise 0.4s cubic-bezier(0.2, 0.7, 0.2, 1) both',
        wait: 'wait 1.1s ease-in-out infinite alternate',
        ping2: 'ping2 2s cubic-bezier(0.2, 0.6, 0.3, 1) infinite',
      },
    },
  },
  plugins: [],
};
