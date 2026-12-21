// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { memberIds } from '../../src/logic/pairing.ts'
import { takeOutOfCull } from '../../src/loupe/take-out-of-cull.ts'
import { fakeCullContext } from './cull-context-fake.ts'

describe('takeOutOfCull', () => {
	// spec: LOUPE-005.24
	it('takes trashed files out of the real cull and moves the loupe on to the next photo', async () => {
		const { context, opening } = await fakeCullContext()
		const { cull } = context
		const pictures = cull.pictures.value
		const shown = pictures[1]!
		opening.loupe.value = { pictures, index: 1 }

		takeOutOfCull(cull, opening.loupe)(new Set(memberIds(shown)))

		expect(cull.pictures.value).not.toContain(shown)
		expect(cull.pictures.value).toHaveLength(pictures.length - 1)
		expect(opening.loupe.value?.pictures[opening.loupe.value.index]).toBe(pictures[2])
	})

	// spec: LOUPE-005.24
	it('leaves the cull and the loupe alone for files it does not hold', async () => {
		const { context, opening } = await fakeCullContext()
		const pictures = context.cull.pictures.value
		opening.loupe.value = { pictures, index: 0 }

		takeOutOfCull(context.cull, opening.loupe)(new Set([999]))

		expect(context.cull.pictures.value).toEqual(pictures)
		expect(opening.loupe.value?.index).toBe(0)
	})
})
