import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  // Keep the starter on the flat config export that actually runs under the pinned ESLint/Next toolchain.
  ...nextCoreWebVitals,
  {
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
  globalIgnores([
    ".cache/**",
    ".next/**",
    "out/**",
    "build/**",
    "mobile-dist/**",
    "android/app/src/main/assets/**",
    "next-env.d.ts",
    "public/draco/**",
  ]),
]);
