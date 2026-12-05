// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      // Build output in any workspace package (root `dist/` plus
      // `packages/*/dist/` — ADR-019 added the workspace packages).
      "**/dist/**",
      "**/coverage/**",
      "node_modules/**",
      "pnpm-lock.yaml",
      "contracts/**",
      "*.md",
      ".corepack/**",
      ".local-bin/**",
      "*.tgz",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    rules: {
      // Project conventions
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "smart"],
      "prefer-const": "error",
      "no-var": "error",
    },
  },
  {
    // Scripts and config files may use console freely
    files: ["scripts/**/*.ts", "scripts/**/*.js", "*.config.ts"],
    rules: {
      "no-console": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
  {
    // Jekyll site script runs in the browser (no bundler injects globals) —
    // declare exactly the hosts it uses.
    files: ["site/**/*.js"],
    languageOptions: {
      globals: {
        document: "readonly",
        window: "readonly",
        navigator: "readonly",
      },
    },
  },
  {
    // The packed-package consumer program runs under plain Node (no bundler
    // injects globals) — declare exactly the hosts it uses.
    files: ["tests/e2e/consumer/**/*.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        URL: "readonly",
        Headers: "readonly",
        Response: "readonly",
        process: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
      },
    },
  },
);
