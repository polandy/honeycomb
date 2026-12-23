// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../../../../src/logic/edit/aux.ts'

import { describe, expect, it } from 'vitest'
import { buildAux } from '../../../../src/logic/edit/aux.ts'

describe('buildAux', () => {
	it('holds no map at any pixel yet', () => {
		const grid: PixelGrid = { source: { kind: 'rendered' }, width: 2, height: 1, data: Float32Array.of(0, 0, 0, 1, 1, 1) }
		const maps = buildAux(grid)

		expect([maps.at(0, 0), maps.at(1, 0)]).toEqual([{}, {}])
	})
})
