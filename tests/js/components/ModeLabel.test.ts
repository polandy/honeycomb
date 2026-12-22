// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import ModeLabel from '../../../src/components/ModeLabel.vue'

enableAutoUnmount(afterEach)

const label = (view: 'browse' | 'cull', progress: { decided: number, total: number } | null) => mount(ModeLabel, { props: { view, progress } })
const words = (wrapper: ReturnType<typeof label>) => wrapper.text().replace(/\s+/g, ' ')

describe('ModeLabel', () => {
	// spec: BROWSE-002.18
	it('says Cull with the progress and Browse without it, as text that is no control', () => {
		expect(words(label('cull', { decided: 7, total: 10 }))).toBe('Cull · 7/10')
		expect(words(label('cull', { decided: 1840, total: 2000 }))).toBe('Cull · 1,840/2,000')
		expect(words(label('cull', null))).toBe('Cull')
		expect(words(label('browse', { decided: 7, total: 10 }))).toBe('Browse')
		expect(label('cull', null).find('button, a, [tabindex]').exists()).toBe(false)
		expect(label('cull', null).find('svg').exists()).toBe(true)
	})
})
