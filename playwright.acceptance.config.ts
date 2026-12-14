// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig, devices } from '@playwright/test'
import { ACCEPTANCE_RESULTS_DIR, ACCEPTANCE_STATE, acceptanceTarget } from './tests/acceptance/environment.ts'

// Not part of `npm run test:e2e` or CI: it writes reversibly to a real Nextcloud (docs/dev/release-acceptance.md).
export default defineConfig({
	testDir: 'tests/acceptance',
	outputDir: ACCEPTANCE_RESULTS_DIR,
	retries: 0,
	workers: 1,
	reporter: 'list',
	// Nextcloud's service workers would take the page's requests past the route of the write guard and the backend.
	use: { baseURL: acceptanceTarget().url, reducedMotion: 'reduce', trace: 'retain-on-failure', serviceWorkers: 'block' },
	projects: [
		{ name: 'login', testMatch: /login\.setup\.ts$/ },
		{ name: 'desktop', testMatch: /\.acceptance\.ts$/, dependencies: ['login'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, storageState: ACCEPTANCE_STATE } },
		{ name: 'phone', testMatch: /\.acceptance\.ts$/, dependencies: ['login'], use: { ...devices['Pixel 7'], viewport: { width: 412, height: 915 }, storageState: ACCEPTANCE_STATE } },
		{ name: 'tablet', testMatch: /\.acceptance\.ts$/, dependencies: ['login'], use: { ...devices['Desktop Chrome'], viewport: { width: 820, height: 1180 }, hasTouch: true, storageState: ACCEPTANCE_STATE } },
	],
})
