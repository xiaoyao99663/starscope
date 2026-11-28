import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
    plugins: [react()],
    // GitHub Pages 子路径部署使用相对路径，避免资源 404
    base: './',
    build: {
        outDir: 'dist',
        chunkSizeWarningLimit: 900,
    },
});
