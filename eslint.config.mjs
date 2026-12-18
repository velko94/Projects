export default [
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
  {
    files: ["irrigation-api/**/*.js"],
    rules: {
      "no-unused-vars": "warn",
      "no-undef": "off",
    },
  },
];