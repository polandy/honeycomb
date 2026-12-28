// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrashBinOffError } from '../../../src/api/index.ts'
import { offersUndo, undoExport } from '../../../src/edit/export-undo.ts'
import { logger } from '../../../src/shared/logger.ts'

const COPY = { fileId: 12, etag: 'e1', path: '/Photos/harbour.jpg', name: 'harbour.jpg' }
beforeEach(() => void vi.spyOn(logger, 'warn').mockImplementation(() => undefined))
afterEach(() => document.body.replaceChildren())

/** The page as the server renders it. */
function page({ isProtected = false, capabilities }: { isProtected?: boolean, capabilities?: unknown }) {
	const app = Object.assign(document.createElement('div'), { id: 'honeycomb' })
	app.dataset.protectOriginals = String(isProtected)
	document.body.append(app)
	if (capabilities !== undefined) {
		document.body.append(Object.assign(document.createElement('input'), { type: 'hidden', id: 'initial-state-core-capabilities', value: typeof capabilities === 'string' ? capabilities : btoa(JSON.stringify(capabilities)) }))
	}
}

describe('whether Undo is offered', () => {
	// spec: EDIT-008.11
	it.each([
		['with a trash bin', { capabilities: { files: { undelete: true } } }, true],
		['without a trash bin', { capabilities: { files: { undelete: false } } }, false],
		['with the trash bin app off', { capabilities: { files: {} } }, false],
		['with protected originals', { isProtected: true, capabilities: { files: { undelete: true } } }, false],
		['on a page that does not tell', {}, true],
		['on a page whose state cannot be read', { capabilities: '%' }, true],
	])('%s', (_what, state, offered) => {
		page(state)

		expect(offersUndo()).toBe(offered)
	})
})

describe('Undo of an export', () => {
	// spec: EDIT-008.11
	it('moves only the copy to the trash bin, as long as it is unchanged', async () => {
		const asked: unknown[] = []
		const undone = await undoExport(COPY, async (pictures) => {
			asked.push(pictures)
			return [[{ fileId: 12, result: 'trashed' }]]
		})

		expect(asked).toEqual([[[{ fileId: 12, etag: 'e1' }]]])
		expect(undone).toEqual({ isGone: true, text: 'harbour.jpg moved to the trash bin' })
	})

	// spec: EDIT-008.11
	it.each([
		['was changed', async () => [[{ fileId: 12, result: 'changed' }]], 'harbour.jpg was changed after the export, so it stays.'],
		['is gone', async () => [[{ fileId: 12, result: 'notFound' }]], 'harbour.jpg is no longer there.'],
		['would not be kept', async () => [[{ fileId: 12, result: 'noTrashBin' }]], 'The trash bin would not keep harbour.jpg, so it stays.'],
		['is locked', async () => [[{ fileId: 12, result: 'locked' }]], 'Could not undo the export. harbour.jpg stays.'],
		['has no answer', async () => [], 'Could not undo the export. harbour.jpg stays.'],
		['meets a trash bin that is off', () => Promise.reject(new TrashBinOffError('off')), 'The trash bin would not keep harbour.jpg, so it stays.'],
		['does not reach the server', () => Promise.reject(new Error('down')), 'Could not undo the export. harbour.jpg stays.'],
	])('says so when the copy %s', async (_what, trash, text) => {
		expect(await undoExport(COPY, trash)).toEqual({ isGone: false, text })
	})
})
