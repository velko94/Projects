import js from "@eslint/js";

const browserGlobals = {
  window: "readonly",
  document: "readonly",
  console: "readonly",
  fetch: "readonly",
  localStorage: "readonly",
  sessionStorage: "readonly",
  setTimeout: "readonly",
  clearTimeout: "readonly",
  setInterval: "readonly",
  clearInterval: "readonly",
  URL: "readonly",
  URLSearchParams: "readonly",
  alert: "readonly",
  confirm: "readonly",
};

export default [
  js.configs.recommended,
  {
    ignores: [
      "**/node_modules/**",
      "Ludo/**",
      "MandN/**",
      "google gover/**",
      "net it final/**",
      "proekt.backend/**",
    ],
  },
  {
    files: ["irrigation-api/frontend/**/*.js"],
    languageOptions: {
      globals: browserGlobals,
    },
  },
];