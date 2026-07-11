import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Configuración mínima: React + salida estándar.
// Las extensiones se trocean solas en ficheros separados gracias a import() dinámico.
export default defineConfig({
  plugins: [react()],
  build: {
    // El catálogo CIE-10 (N-6, ~4,7 MB) es un chunk PEREZOSO a propósito: solo
    // se descarga al usar el scribe/buscador y la PWA lo cachea. Subimos el
    // límite del aviso para que la build quede limpia sin ocultar regresiones
    // en los chunks de la aplicación (que siguen <200 KB).
    chunkSizeWarningLimit: 5000,
  },
});
