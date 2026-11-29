import {defineConfig} from 'vite';

// Built into the GitHub Pages folder of the repository.
export default defineConfig({
  base:'./',
  build:{
    outDir:'../docs/dragons/mvp',
    emptyOutDir:true,
    assetsInlineLimit:0,
    chunkSizeWarningLimit:900
  },
  server:{host:'127.0.0.1',port:5180,strictPort:true}
});
