// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { markerLegend, markerWords } from '../../../src/components/file-kind-words.ts'
import { MARKER_STATES } from '../../../src/logic/file-marker.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'

const MARK = TRANSLATED_MARK

describe('markerWords', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: GRID-001.37
	it.each([
		['pair', 'JPEG + RAW pair', 'Both files stay together; delete and move act on the pair.'],
		['keep', 'Keep RAW', 'Remove RAWs skips this RAW.'],
		['jpg', 'JPEG only', 'No RAW with this name; Keep RAW does not apply.'],
		['raw', 'RAW only', 'No JPEG with this name; the preview comes from the RAW.'],
		['queue', 'RAW will be removed', 'Remove RAWs moves this RAW to the trash bin.'],
	] as const)('words the %s state exactly as the approved mockup', (state, title, sentence) => {
		expect(markerWords(state)).toEqual({ title: `${MARK}${title}`, sentence: `${MARK}${sentence}` })
	})

	// spec: GRID-001.37
	it('lists every state in the legend and marks only the current one', () => {
		for (const state of MARKER_STATES) {
			const rows = markerLegend(state)

			expect(rows.map((row) => row.title)).toEqual(MARKER_STATES.map((each) => markerWords(each).title))
			expect(rows.filter((row) => row.current).map((row) => row.title)).toEqual([markerWords(state).title])
		}
	})
})
