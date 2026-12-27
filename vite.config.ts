
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { storeCategoryBootstrap } from './scripts/storeCategoryBootstrap';

const adminBuildVersion = process.env.VERCEL_DEPLOYMENT_ID || `${Date.now()}`;

const adminBuildMetadata = (): Plugin => ({
  name: 'allshop-admin-build-metadata',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'admin-build.json',
      source: JSON.stringify({ version: adminBuildVersion }),
    });
  },
});

export default defineConfig({
    plugins: [
      tailwindcss(),
      react(),
      adminBuildMetadata(),
      storeCategoryBootstrap(),
      VitePWA({
        // Uma atualização automática a meio de um formulário administrativo
        // pode apagar trabalho ainda não guardado. O utilizador escolhe quando
        // aplicar a nova versão através do aviso apresentado na interface.
        registerType: 'prompt',
        injectRegister: false,
        manifest: false,
        strategies: 'injectManifest',
        srcDir: 'src/pwa',
        filename: 'sw.ts',
        injectManifest: {
          rollupFormat: 'iife',
          globIgnores: ['admin.html', 'admin-sw.js', 'admin-build.json', 'assets/admin-*.js', 'assets/admin-*.css', 'assets/AnnualRecap-*.js', 'assets/AnnualRecap-*.css'],
        },
      })
    ],
    base: '/', 
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
      chunkSizeWarningLimit: 3000,
      rollupOptions: {
        input: {
          loja: 'index.html',
          admin: 'admin.html'
        }
      }
    }
});
