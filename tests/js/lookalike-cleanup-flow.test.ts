// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CleanupApi } from '../../src/duplicates/cleanup-job.ts'
import type { RunRestore } from '../../src/logic/cleanup-runs.ts'
import type { DuplicateTrashGroup } from '../../src/logic/duplicates-cleanup.ts'
import type { LookalikeCopies } from '../../src/logic/lookalike-group.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useDuplicatesCleanup } from '../../src/duplicates/cleanup-job.ts'
import { useLookalikeCleanup } from '../../src/loupe/use-lookalike-cleanup.ts'
import { copy, group, lockedCopy } from './duplicates-fixtures.ts'

const f = (fileId: number) => ({ fileId, name: `IMG_${fileId}.jpg`, size: 100, etag: `e${fileId}`, role: 'rendered' as const })
const kind = 'trip' as const

/** The shown photo 1 kept, its copy 2 marked *Remove*, the locked copy 3 never. */
const COPIES: LookalikeCopies = {
	...group('g', { keeper: 0, copies: [] }),
	copies: [{ ...copy(1, f(1)), kind, folderId: 5 }, { ...copy(2, f(2)), rating: 3, kind: 'backup', folderId: 6 }, { ...lockedCopy(3, 'Photos/Best of', f(3)), kind: 'selection', folderId: 7 }],
}

/** A fake server that trashes every file, holding the trash until `release` when `hold`; the restore answers `restored`. */
function fakeServer({ hold = false, restored = { restored: 1, gone: 0, failed: 0 } as RunRestore } = {}) {
	const sent: DuplicateTrashGroup[] = []
	let release = () => {}
	const held = new Promise<void>((resolve) => {
		release = resolve
	})
	const api: CleanupApi = {
		merge: {
			lookupSidecars: async () => [],
			lookupEmbeddedXmp: async (ids) => ids.map(() => ({ result: 'none' as const })),
			saveSidecars: async (items) => items.map(() => ({ result: 'saved' as const, fileId: 9, etag: 'x', size: 1, mtime: 1 })),
			saveFlags: async () => ({ saved: [], skipped: [] }),
			now: () => ({ epochMs: 0, offsetMinutes: 0 }),
		},
		trash: async (groups, run) => {
			sent.push(...groups)
			if (hold) {
				await held
			}
			return { groups: groups.map((each) => each.copies.map((files) => files.map(({ fileId }) => ({ fileId, result: 'trashed' })))), run: run ?? 'abcdefgh12345678' }
		},
		restore: async () => restored,
		emptyFolders: async () => [],
		trashFolder: async () => undefined,
	}
	return { api, sent, release: () => release() }
}

function flow(options: Parameters<typeof fakeServer>[0] = {}, originalsProtected = false) {
	const server = fakeServer(options)
	const cleanup = useDuplicatesCleanup(server.api, () => true, () => {})
	const takenOut: number[][] = []
	const invalidated: number[][] = []
	const removal = useLookalikeCleanup({
		cleanup,
		originalsProtected,
		writeFlagsToXmp: () => false,
		handOff: true,
		takeOut: (fileIds) => void takenOut.push([...fileIds]),
		invalidate: (fileIds) => void invalidated.push([...fileIds]),
	})
	removal.opened()
	return { server, cleanup, removal, takenOut, invalidated }
}

describe('useLookalikeCleanup', () => {
	// spec: LOUPE-005.19
	it('asks about the copies marked Remove, never the locked one, and moves nothing on Cancel', () => {
		const { removal, server } = flow()

		removal.ask(COPIES)
		expect(removal.confirming.value).toEqual({ group: COPIES, keeper: 0, removed: [1] })
		removal.cancel()

		expect(removal.confirming.value).toBeNull()
		expect(server.sent).toEqual([])
	})

	// spec: LOUPE-005.20, LOUPE-005.24
	it('runs the confirmed removal, then disables the button and takes the trashed files out of the cull on close', async () => {
		const { removal, server, takenOut, invalidated, cleanup } = flow()
		expect(removal.allowed.value).toBe(true)
		expect(removal.view.value.cleanup).toBeNull()

		removal.ask(COPIES)
		await removal.confirm()

		expect(server.sent.map((each) => each.copies)).toEqual([[[{ fileId: 2, etag: 'e2' }]]])
		expect(removal.allowed.value).toBe(false)
		expect(removal.cardShown.value).toBe(true)
		expect(removal.view.value).toMatchObject({ allowed: false, confirming: null, cleanup, writeFlagsToXmp: false, handOff: true, originalsProtected: false })
		expect(takenOut).toEqual([])

		removal.closed()
		expect(takenOut).toEqual([[2]])
		expect(invalidated).toEqual([[1, 2, 3]])

		removal.opened()
		expect(removal.allowed.value).toBe(true)
		expect(removal.cardShown.value).toBe(false)
	})

	// spec: LOUPE-005.24
	it('takes the files out when a run still going at close ends', async () => {
		const { removal, server, takenOut } = flow({ hold: true })
		removal.ask(COPIES)
		const running = removal.confirm()
		await flushPromises()

		removal.closed()
		expect(takenOut).toEqual([])
		server.release()
		await running

		expect(takenOut).toEqual([[2]])
	})

	// spec: LOUPE-005.24
	it('takes nothing out once Restore all brought every copy back, and everything after a partial restore', async () => {
		const whole = flow()
		whole.removal.ask(COPIES)
		await whole.removal.confirm()
		await whole.cleanup.restore()
		whole.removal.closed()
		expect(whole.takenOut).toEqual([])
		expect(whole.invalidated).toEqual([[1, 2, 3]])

		const partly = flow({ restored: { restored: 0, gone: 1, failed: 0 } })
		partly.removal.ask(COPIES)
		await partly.removal.confirm()
		await partly.cleanup.restore()
		partly.removal.closed()
		expect(partly.takenOut).toEqual([[2]])
	})

	// spec: LOUPE-005.22
	it('allows no removal while the originals are protected, without a cleanup, or while one runs', async () => {
		expect(flow({}, true).removal.allowed.value).toBe(false)
		const none = useLookalikeCleanup({ cleanup: null, originalsProtected: false, writeFlagsToXmp: () => true, handOff: false, takeOut: () => {}, invalidate: () => {} })
		expect(none.allowed.value).toBe(false)

		const { removal, cleanup, server } = flow({ hold: true })
		const elsewhere = cleanup.run([{ group: COPIES, keeper: 0, removed: [1] }])
		await flushPromises()
		expect(removal.allowed.value).toBe(false)
		expect(removal.cardShown.value).toBe(false)
		server.release()
		await elsewhere
		expect(removal.allowed.value).toBe(true)
	})

	// spec: LOUPE-005.19
	it('closes without a run and touches nothing', () => {
		const { removal, takenOut, invalidated } = flow()
		removal.closed()
		expect([takenOut, invalidated]).toEqual([[], []])
	})
})
