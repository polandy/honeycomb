// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest'

/** The config of a suite against a real Nextcloud, loaded as a run with its variables set. */
async function realInstanceConfig(suite: 'acceptance' | 'smoke') {
	vi.stubEnv('HONEYCOMB_SMOKE_URL', 'https://cloud.example.org')
	vi.stubEnv('HONEYCOMB_SMOKE_USER', 'user')
	vi.stubEnv('HONEYCOMB_SMOKE_PASSWORD', 'password')
	vi.resetModules()
	return suite === 'acceptance' ? (await import('../../playwright.acceptance.config.ts')).default : (await import('../../playwright.smoke.config.ts')).default
}

describe('playwright configs against a real instance', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	// Nextcloud's service workers (files preview, notifications) take the page's requests past the write guard and the backend route.
	it.each(['acceptance', 'smoke'] as const)('blocks service workers in every project of the %s suite', async (suite) => {
		const config = await realInstanceConfig(suite)
		const projects = config.projects ?? []

		expect(projects.length).toBeGreaterThan(0)
		for (const project of projects) {
			expect({ name: project.name, serviceWorkers: { ...config.use, ...project.use }.serviceWorkers }).toEqual({ name: project.name, serviceWorkers: 'block' })
		}
	})
})
