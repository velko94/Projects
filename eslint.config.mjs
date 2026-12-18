import js from "@eslint/js";

const browserGlobals = {
  window: "readonly",
  document: "readonly",
  navigator: "readonly",
  Element: "readonly",
  console: "readonly",
  fetch: "readonly",
  localStorage: "readonly",
  sessionStorage: "readonly",
  setTimeout: "readonly",
  clearTimeout: "readonly",
  setInterval: "readonly",
  clearInterval: "readonly",
  atob: "readonly",
  btoa: "readonly",
  URL: "readonly",
  URLSearchParams: "readonly",
  alert: "readonly",
  confirm: "readonly",
};

const appHtmlHandlers = {
  openRegisterModal: "readonly",
  openAddZoneModal: "readonly",
  registerUser: "readonly",
  loginUser: "readonly",
  logoutUser: "readonly",
  addZone: "readonly",
  submitRenameZone: "readonly",
  togglePasswordVisibility: "readonly",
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
    files: ["irrigation-api/frontend/**/*.js", "**/frontend/**/*.js"],
    rules: {
      "no-unused-vars": ["error", { vars: "local", args: "after-used" }],
    },
  },
  {
    files: ["irrigation-api/frontend/app.js"],
    languageOptions: {
      globals: appHtmlHandlers,
    },
  },
  {
    files: ["**/gulpfile.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        require: "readonly",
        module: "readonly",
        exports: "readonly",
        __dirname: "readonly",
        __filename: "readonly",
        process: "readonly",
        console: "readonly",
      },
    },
  },
];

