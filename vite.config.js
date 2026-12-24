import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        // The offline edition embeds the application as one self-contained module.
        // Babylon's optional WebGPU imports must therefore be inlined as well.
        inlineDynamicImports: true
      }
    }
  }
})
