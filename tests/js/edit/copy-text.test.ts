// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarFailure } from '../../../src/logic/sidecar-sync.ts'

import { describe, expect, it } from 'vitest'
import { failedPictures, groupLabel, notPastedText, outcomeText, pastedText, pasteFailureReason, settingLabel, settingValue } from '../../../src/edit/copy-text.ts'
import { clipOf } from '../../../src/edit/edit-clipboard.ts'
import { COPY_GROUPS } from '../../../src/logic/edit/copy-selection.ts'
import { exposed, failureOf, NO_CHANGE, pairOf, photo, SIZE, writeOf } from './edit-fakes.ts'

describe('the toast of a paste', () => {
	const raw = (checked: string[]) => clipOf({ ...writeOf(exposed(1)), source: { kind: 'raw', asShot: { temperature: 5000, tint: 0 } } }, 'IMG_1', new Set(checked))
	// spec: EDIT-006.8, EDIT-012.3
	it.each([
		[clipOf(writeOf(exposed(1)), 'IMG_1', new Set(['exposure'])), 'rendered', 'Pasted 1 setting'],
		[raw(['exposure', 'contrast', 'whiteBalance', 'profile']), 'rendered', 'Pasted 2 settings. White balance and profile stay as they are.'],
		[raw(['exposure', 'whiteBalance']), 'rendered', 'Pasted 1 setting. White balance stays as it is.'],
		[raw(['exposure', 'profile']), 'rendered', 'Pasted 1 setting. Profile stays as it is.'],
		[clipOf(writeOf(exposed(1)), 'IMG_1', new Set(['exposure', 'incrementalTemperature', 'incrementalTint'])), 'raw', 'Pasted 1 setting. White balance stays as it is.'],
	] as const)('counts what arrived and names what stayed', (clip, kind, text) => {
		expect(pastedText(clip, kind)).toBe(text)
	})
})

describe('the words of the dialog', () => {
	const PHOTO = { settings: NO_CHANGE, source: { kind: 'rendered' }, size: SIZE, orientation: 1 } as const

	// spec: EDIT-006.3
	it.each([
		['exposure', { settings: exposed(0.5) }, '+0.50'],
		['contrast', {}, '0'],
		['grayscale', { settings: { ...NO_CHANGE, grayscale: true } }, 'On'],
		['grayscale', {}, 'Off'],
		['crop', {}, 'Whole photo'],
		['crop', { settings: { ...NO_CHANGE, crop: { cx: 0, cy: 0, w: 1300.4, h: 200, angle: 2 } } }, '1,300 × 200'],
		['crop', { size: null, settings: { ...NO_CHANGE, crop: { cx: 0, cy: 0, w: 300, h: 200, angle: 2 } } }, 'On'],
		['straighten', { settings: { ...NO_CHANGE, crop: { cx: 0, cy: 0, w: 300, h: 200, angle: 2 } } }, '+2.0°'],
		['rotate', { orientation: 8 }, '270°'],
		['flip', { orientation: 7 }, 'On'],
		['whiteBalance', { source: { kind: 'raw', asShot: { temperature: 5000, tint: 0 } } }, '5000 K'],
		['profile', { source: { kind: 'raw' } }, 'Standard'],
	] as const)('shows the value of %s', (id, changed, text) => {
		expect(settingValue(id, { ...PHOTO, ...changed })).toBe(text)
	})

	it('names every group and setting of both kinds', () => {
		const groups = [...COPY_GROUPS.rendered, ...COPY_GROUPS.raw]
		expect(groups.map(({ id }) => groupLabel(id))).toEqual(groups.map(({ label }) => label))
		const settings = groups.flatMap((group) => group.settings)
		expect(settings.map(({ id }) => settingLabel(id))).toEqual(settings.map(({ label }) => label))
	})
})

describe('the words of a failure', () => {
	const unreachable: SidecarFailure = failureOf(photo(1), 'unreachable')

	// spec: EDIT-006.12
	it('says No connection only on a device without one', () => {
		expect(pasteFailureReason(unreachable, false)).toBe('No connection')
		expect(pasteFailureReason(unreachable, true)).toBe('Could not reach the server')
		expect(pasteFailureReason(failureOf(photo(1), 'locked'), false)).toBe('The sidecar is locked (another process is writing to it)')
	})

	it('counts a pair whose two sidecars failed once', () => {
		const pair = pairOf(1)
		const result = { written: [], skipped: [], failed: [failureOf(pair, 'locked', 0), failureOf(pair, 'locked', 1)], tried: [], stopped: false }

		expect(failedPictures(result)).toEqual([pair])
		expect(outcomeText(result)).toBe('0 written, 1 failed')
	})

	it('names the reason in the toast', () => {
		expect(notPastedText([failureOf(photo(1), 'notPermitted')])).toBe('Could not paste the settings. You may not change this sidecar or create files in its folder')
		expect(notPastedText([])).toBe('Could not paste the settings')
	})
})
