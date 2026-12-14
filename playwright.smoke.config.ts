// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig, devices } from '@playwright/test'
import { SMOKE_RESULTS_DIR, SMOKE_STATE, smokeTarget } from './tests/smoke/environment.ts'

// Not part of `npm run test:e2e` or CI: it reads a real Nextcloud (docs/user/admin/smoke-test.md).
export default defineConfig({
	testDir: 'tests/smoke',
	outputDir: SMOKE_RESULTS_DIR,
	retries: 0,
	workers: 1,
	reporter: 'list',
	// Nextcloud's service workers would take the page's requests past the route of the write guard and the backend.
	use: { baseURL: smokeTarget().url, reducedMotion: 'reduce', trace: 'retain-on-failure', serviceWorkers: 'block' },
	projects: [
		{ name: 'login', testMatch: /login\.setup\.ts$/ },
		{ name: 'desktop', testMatch: /\.smoke\.ts$/, dependencies: ['login'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, storageState: SMOKE_STATE } },
		{ name: 'phone', testMatch: /\.smoke\.ts$/, dependencies: ['login'], use: { ...devices['Pixel 7'], storageState: SMOKE_STATE } },
	],
})
