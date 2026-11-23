import { defineConfig, globalIgnores } from "eslint/config";
import { FlatCompat } from "@eslint/eslintrc";

// eslint-config-next@15 (matching next@15) still exports legacy
// eslintrc-style configs, so they are translated to flat config here. When
// the project upgrades to Next 16 these two extends can go back to direct
// imports of the flat configs.
const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
});

const nextVitals = compat.extends("eslint-config-next/core-web-vitals");
const nextTs = compat.extends("eslint-config-next/typescript");

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Route handlers often need a `request` argument they do not use.
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Playwright output (the HTML report bundles minified third-party JS).
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
