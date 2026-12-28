// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	plugins: [vue()],
	test: {
		include: ['tests/js/**/*.test.ts'],
		passWithNoTests: true,
		restoreMocks: true,
		unstubGlobals: true,
		unstubEnvs: true,
		// Lets Vite handle the CSS that @nextcloud/vue imports.
		server: { deps: { inline: ['@nextcloud/vue'] } },
		coverage: {
			provider: 'v8',
			include: ['src/**/*.ts', 'src/**/*.vue'],
			// Entry and logger wiring; the e2e case covers them.
			exclude: ['src/app/main.ts', 'src/trash/orphaned-sidecars-main.ts', 'src/statistics/statistics-main.ts', 'src/hashes/hash-worker.ts', 'src/series/peaking-worker.ts', 'src/raw/decoder/worker-entry.ts', 'src/shared/logger.ts'],
			reporter: ['text', 'lcov'],
			thresholds: {
				'src/logic/**/*.ts': { lines: 95, branches: 90 },
				'src/api/*.ts': { lines: 90, branches: 85, perFile: true },
				'src/{app,cull,edit,folders,grid,hashes,immich,loupe,move,series,settings,shared,sidecars,statistics,trash}/*.ts': { lines: 75, branches: 75, perFile: true },
				'src/raw/**/*.ts': { lines: 75, branches: 75, perFile: true },
				'src/**/*.vue': { lines: 75, branches: 75, perFile: true },
				'src/selection-folders/{copy-class,trip-tag,preview-model,folder-menu-state}.ts': { lines: 95, branches: 90, perFile: true },
				'src/selection-folders/{register,scan-run,selection-folders-api,selection-folders-text,folder-menu}.ts': { lines: 75, branches: 75, perFile: true },
			},
		},
	},
})
