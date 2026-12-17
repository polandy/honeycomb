// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { readAppVersion, releaseNotesUrl, versionCopyText, versionLabel } from '../../src/shared/app-version.ts'

/** Puts a root element with the given data attributes on the page. */
function pageWith(attributes: Record<string, string>) {
	const root = document.createElement('div')
	root.id = 'honeycomb'
	for (const [name, value] of Object.entries(attributes)) {
		root.setAttribute(name, value)
	}
	document.body.append(root)
}

afterEach(() => document.body.replaceChildren())

describe('readAppVersion', () => {
	// spec: APP-001.41
	it('reads both versions from the root element', () => {
		pageWith({ 'data-version': '0.15.0', 'data-nextcloud-version': '32.0.3' })

		expect(readAppVersion()).toEqual({ honeycomb: '0.15.0', nextcloud: '32.0.3' })
	})

	// spec: APP-001.41
	it.each([
		['an empty string', { 'data-version': '' }],
		['whitespace only', { 'data-version': '  \n' }],
		['a missing attribute', { 'data-nextcloud-version': '32.0.3' }],
	])('is null for %s', (_name, attributes) => {
		pageWith(attributes)

		expect(readAppVersion()).toBeNull()
	})

	// spec: APP-001.41
	it('is null without a root element', () => {
		expect(readAppVersion()).toBeNull()
	})

	// spec: APP-001.41
	it('keeps a pre-release and a multi-digit version verbatim', () => {
		pageWith({ 'data-version': '0.16.0-beta.1' })
		expect(readAppVersion()?.honeycomb).toBe('0.16.0-beta.1')
		document.body.replaceChildren()
		pageWith({ 'data-version': '0.15.10' })
		expect(readAppVersion()?.honeycomb).toBe('0.15.10')
	})

	// spec: APP-001.41
	it('has no Nextcloud version when it is empty or missing', () => {
		pageWith({ 'data-version': '0.15.0', 'data-nextcloud-version': ' ' })
		expect(readAppVersion()).toEqual({ honeycomb: '0.15.0', nextcloud: null })
		document.body.replaceChildren()
		pageWith({ 'data-version': '0.15.0' })
		expect(readAppVersion()).toEqual({ honeycomb: '0.15.0', nextcloud: null })
	})
})

describe('what the version says', () => {
	const full = { honeycomb: '0.15.10', nextcloud: '32.0.3' }

	// spec: APP-001.41
	it('labels the footer line', () => {
		expect(versionLabel(full)).toBe('honeycomb 0.15.10')
	})

	// spec: SETTINGS-001.43
	it('copies both versions, or the app version alone', () => {
		expect(versionCopyText(full)).toBe('honeycomb 0.15.10, Nextcloud 32.0.3')
		expect(versionCopyText({ honeycomb: '0.15.10', nextcloud: null })).toBe('honeycomb 0.15.10')
	})

	// spec: SETTINGS-001.43
	it('links the release notes of the tag', () => {
		expect(releaseNotesUrl({ honeycomb: '0.16.0-beta.1', nextcloud: null })).toBe('https://github.com/polandy/honeycomb/releases/tag/v0.16.0-beta.1')
	})
})
