import { defineConfig, mergeConfig } from "vite";
import { defineConfig as defineVitestConfig } from "vitest/config";
import viteConfig from "./vite.config";

// Config de tests separada de vite.config.ts (que queda intacto para el build
// de producción). Reutiliza el mismo plugin de React vía mergeConfig.
export default mergeConfig(
  viteConfig,
  defineVitestConfig({
    test: {
      environment: "jsdom",
      setupFiles: ["./tests/setup.ts"],
      globals: true,
      css: false,
      coverage: {
        provider: "v8",
        reporter: ["text", "html"],
        include: ["src/nucleo/**", "src/extensiones/**"],
        exclude: ["src/**/*.test.{ts,tsx}", "src/nucleo/terminologia/datos/**"],
      },
    },
  })
);
