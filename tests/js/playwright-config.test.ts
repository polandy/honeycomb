// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'

const WEBKIT_PROJECTS = ['webkit', 'webkit-ipad', 'webkit-ipad-portrait']

/** The e2e config as a run with `HONEYCOMB_E2E_WEBKIT=1` loads it. */
async function webkitConfig() {
	vi.stubEnv('HONEYCOMB_E2E_WEBKIT', '1')
	vi.resetModules()
	return (await import('../../playwright.config.ts')).default
}

describe('playwright config', () => {
	// The first WebKit start of a CI job took 20.7 s once, inside the 30 s budget of the case that met it.
	it('starts WebKit once in a project of its own before any WebKit case runs', async () => {
		const projects = (await webkitConfig()).projects ?? []
		const start = projects.find((project) => project.name === 'webkit-start')

		expect(start?.use?.defaultBrowserType).toBe('webkit')
		expect(start?.dependencies ?? []).toEqual([])
		for (const name of WEBKIT_PROJECTS) {
			expect(projects.find((project) => project.name === name)?.dependencies).toEqual(['login', 'webkit-start'])
		}
	})

	it('runs only the login setup in the login project', async () => {
		const login = ((await webkitConfig()).projects ?? []).find((project) => project.name === 'login')

		expect(String(login?.testMatch)).toBe(String(/login\.setup\.ts$/))
	})
})
