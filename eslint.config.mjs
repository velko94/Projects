import js from "@eslint/js";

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
      "vizitka/**",
    ],
  },
];