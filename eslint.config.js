import js from "@eslint/js";
import hooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["**/.next/", "**/node_modules/", "**/next-env.d.ts", "tests/pages/", "test-results/", "playwright-report/"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  hooks.configs.flat.recommended,
  {
    rules: {
      "no-undef": "off", // TypeScript checks this.
      "no-empty-pattern": "off", // Playwright fixtures need it.
      "react-hooks/rules-of-hooks": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": ["error"],
    },
  },
  {
    files: ["tests/**"],
    rules: { "react-hooks/rules-of-hooks": "off", "@typescript-eslint/no-explicit-any": "off" },
  },
  {
    files: ["apps/web/src/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Page text is never inserted as HTML (SEC-07)." },
        { selector: "MemberExpression[object.name='sql'][property.name='raw']", message: "Queries take parameters only (SEC-07)." },
      ],
    },
  },
  {
    // DAT-01: only the data layer talks to the database, so every query is in one place to review.
    files: ["apps/web/src/**"],
    ignores: ["apps/web/src/server/data/**", "apps/web/src/server/db/**", "apps/web/src/server/auth/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["**/db/client*", "**/db/schema*", "drizzle-orm*", "pg"], message: "Use a function in server/data." }] }] },
  },
);
