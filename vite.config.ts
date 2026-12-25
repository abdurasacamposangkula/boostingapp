import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          // Generate dist/version.json + inject app-build-id meta tag for zero-uninstall in-app updates
          const indexPath = path.join(distDir, 'index.html');
          if (fs.existsSync(indexPath)) {
            const indexHtml = fs.readFileSync(indexPath, 'utf8');
            const assetsDir = path.join(distDir, 'assets');
            const assetFiles: string[] = [];
            if (fs.existsSync(assetsDir)) {
              for (const entry of fs.readdirSync(assetsDir).sort()) {
                const full = path.join(assetsDir, entry);
                if (fs.statSync(full).isFile()) {
                  assetFiles.push(`/assets/${entry}`);
                }
              }
            }
            const hash = crypto.createHash('sha256');
            hash.update(indexHtml);
            for (const f of assetFiles) {
              hash.update(f);
            }
            const buildId = hash.digest('hex').slice(0, 12);
            const updatedHtml = indexHtml.includes('name="app-build-id"')
              ? indexHtml.replace(
                  /<meta\s+name="app-build-id"\s+content="[^"]*"\s*\/?>/i,
                  `<meta name="app-build-id" content="${buildId}" />`,
                )
              : indexHtml.replace(
                  '</head>',
                  `    <meta name="app-build-id" content="${buildId}" />\n  </head>`,
                );
            fs.writeFileSync(indexPath, updatedHtml, 'utf8');

            const versionAssets = [
              '/',
              '/manifest.json',
              '/chocoph-icon.jpg',
              ...assetFiles,
            ];
            fs.writeFileSync(
              path.join(distDir, 'version.json'),
              JSON.stringify(
                {
                  buildId,
                  builtAt: new Date().toISOString(),
                  assets: versionAssets,
                },
                null,
                2,
              ),
              'utf8',
            );
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
