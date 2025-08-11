/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{html,js,svelte,ts}'],
  theme: {
    extend: {},
  },
  plugins: [
    require('daisyui'),
  ],
  daisyui: {
    themes: ["light", "dark"], // ライトテーマとダークテーマを有効化
    darkTheme: "dark",
    base: true,
    styled: true,
    utils: true,
    logs: true,
  },
}