// @ts-check
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier/flat";

export default defineConfig(
  { ignores: ["dist/", "evals/results/", "eslint.config.mjs"] },
  {
    files: ["**/*.ts"],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        // test/ is not in tsconfig.json, so lint it with the default project.
        projectService: { allowDefaultProject: ["test/*.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // `const { dropped, ...rest } = obj` is how we omit keys.
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
    },
  },
  eslintConfigPrettier, // last: turns off rules that clash with Prettier
);
