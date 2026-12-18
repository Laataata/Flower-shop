/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{html,ts}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#dce1ed', // enables bg-brand
          dark: '#545F77',    // enables bg-brand-dark
          blue: '#BCC7E7',
          white: '#f7f7f7'
        },
        surface: '#f7f7f7',   // enables bg-surface
      },
    },
    },
  
  plugins: [],
}