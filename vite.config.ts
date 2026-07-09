import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Configuración mínima: React + salida estándar.
// Las extensiones se trocean solas en ficheros separados gracias a import() dinámico.
export default defineConfig({
  plugins: [react()],
});
