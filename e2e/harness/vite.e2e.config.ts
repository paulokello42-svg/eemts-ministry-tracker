import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import { defineConfig, type Plugin } from 'vite';
import { handleMockApiRequest } from './mockApi';

const harnessDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(harnessDir, '../..');
const pluginAssetsDir = path.resolve(repoRoot, 'eemts-ministry-tracker/assets');

const MIME_BY_EXT: Record<string, string> = {
	'.json': 'application/json; charset=UTF-8',
	'.css': 'text/css; charset=UTF-8',
	'.js': 'application/javascript; charset=UTF-8',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.webp': 'image/webp',
};

function eemtsHarnessPlugin(): Plugin {
	return {
		name: 'eemts-zero-docker-e2e-harness',
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				const rawUrl = req.url || '/';
				const urlObj = new URL(rawUrl, 'http://localhost:4173');
				const pathname = urlObj.pathname;

				if (pathname === '/' || pathname === '/index.html') {
					res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
				}

				if (pathname.startsWith('/wp-json/eemts/v1/')) {
					void handleMockApiRequest(req, res).then((handled) => {
						if (!handled) next();
					}, next);
					return;
				}

				if (pathname === '/sw.js') {
					const swPath = path.resolve(harnessDir, 'public/sw.js');
					fs.readFile(swPath, (err, data) => {
						if (err) {
							next(err);
							return;
						}
						res.statusCode = 200;
						res.setHeader('Content-Type', 'application/javascript; charset=UTF-8');
						res.setHeader('Service-Worker-Allowed', '/');
						res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
						res.end(data);
					});
					return;
				}

				if (pathname.startsWith('/assets/geo/') || pathname.startsWith('/assets/css/') || pathname.startsWith('/assets/icons/')) {
					const rel = pathname.slice('/assets/'.length);
					const resolved = path.resolve(pluginAssetsDir, rel);
					if (!resolved.startsWith(pluginAssetsDir + path.sep)) {
						res.statusCode = 403;
						res.end('Forbidden');
						return;
					}
					fs.readFile(resolved, (err, data) => {
						if (err) {
							res.statusCode = 404;
							res.end('Asset not found');
							return;
						}
						const ext = path.extname(resolved).toLowerCase();
						res.statusCode = 200;
						res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
						res.end(data);
					});
					return;
				}

				next();
			});
		},
	};
}

export default defineConfig({
	root: harnessDir,
	publicDir: path.resolve(harnessDir, 'public'),
	plugins: [react(), eemtsHarnessPlugin()],
	css: {
		postcss: {
			plugins: [tailwindcss({ config: path.resolve(repoRoot, 'tailwind.config.js') })],
		},
	},
	define: {
		'process.env.NODE_ENV': JSON.stringify('development'),
		__EEMTS_REACT_BUILD__: JSON.stringify('development'),
	},
	server: {
		watch: null,
		fs: {
			allow: [repoRoot],
		},
	},
});
