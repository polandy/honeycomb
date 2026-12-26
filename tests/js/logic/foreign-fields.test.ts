// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../../src/logic/decision.ts'

import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { foreignFields } from '../../../src/logic/foreign-fields.ts'

const SIDECAR = 5
const rated = (rating: number): Decision => ({ ...UNDECIDED, rating })
/** Fields read under an ETag honeycomb knows as `e1`, stating three stars. */
const fields = () => foreignFields(() => ({ etag: 'e1', ...rated(3) }))

describe('foreignFields', () => {
	// spec: XMP-003.61
	it('spares the value met under a new ETag, also once it is merged into honeycomb\'s bytes', () => {
		const foreign = fields()
		foreign.met(SIDECAR, 'e2', rated(5))

		expect(foreign.spared(SIDECAR, { rating: 3 }, { rating: 0 }, rated(5))).toEqual({ rating: 5 })
	})

	// spec: XMP-003.61
	it('spares a value it kept once, whatever the next undo expects', () => {
		const foreign = fields()
		foreign.met(SIDECAR, 'e2', rated(5))
		foreign.spared(SIDECAR, { rating: 3 }, { rating: 1 }, rated(5))

		expect(foreign.spared(SIDECAR, { rating: 5 }, { rating: 0 }, rated(5))).toEqual({ rating: 5 })
	})

	// spec: XMP-003.61
	it('spares nothing under the known ETag, of an unknown sidecar, where the value is as expected or as the undo sets it', () => {
		const known = fields()
		known.met(SIDECAR, 'e1', rated(5))
		expect(known.spared(SIDECAR, { rating: 3 }, { rating: 0 }, rated(5))).toEqual({})

		const unknown = foreignFields(() => undefined)
		unknown.met(SIDECAR, 'e2', rated(5))
		expect(unknown.spared(SIDECAR, { rating: 3 }, { rating: 0 }, rated(5))).toEqual({})

		const foreign = fields()
		foreign.met(SIDECAR, 'e2', rated(5))
		expect(foreign.spared(SIDECAR, { rating: 5 }, { rating: 0 }, rated(5))).toEqual({})
		expect(foreign.spared(SIDECAR, { rating: 3 }, { rating: 5 }, rated(5))).toEqual({})
		expect(foreign.spared(SIDECAR, {}, { rating: 0 }, rated(5))).toEqual({})
	})

	// spec: XMP-003.61
	it('forgets a value once the sidecar states another', () => {
		const foreign = fields()
		foreign.met(SIDECAR, 'e2', rated(5))
		foreign.spared(SIDECAR, { rating: 3 }, { rating: 0 }, rated(5))
		foreign.met(SIDECAR, 'e1', rated(4))

		expect(foreign.spared(SIDECAR, { rating: 3 }, { rating: 0 }, rated(5))).toEqual({})
	})
})
