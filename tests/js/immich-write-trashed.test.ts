// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../src/logic/decision.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { useImmichWrite } from '../../src/immich/immich-write.ts'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { fakeApi, FAMILY, PENDING } from './immich-write-fixtures.ts'
import { candidate, checked } from './logic/immich-fixtures.ts'

const TRASHED = { flag: 'rejected', rating: 0, immichRating: null } as const
const UNFLAGGED = { flag: 'unflagged', rating: 0, immichRating: null } as const

describe('useImmichWrite and the undo of a trash', () => {
	// spec: IMMICH-004.33
	it('hands the trashed assets that were written to the undo, and counts the restored ones as written', async () => {
		const server = fakeApi()
		const decided = shallowRef<ReadonlyMap<string, Decision>>(new Map())
		const trashed = vi.fn()
		const write = useImmichWrite(server.api, () => FAMILY, () => decided.value, undefined, undefined, trashed)
		decided.value = new Map([['r1', { ...UNDECIDED, flag: 'rejected' }]])
		const opening = write.open()
		server.candidates[0]!.answer(PENDING)
		await flushPromises()
		server.checks[0]!.answer(PENDING.map(({ assetId }) => checked(assetId)))
		await opening

		const writing = write.write()
		await flushPromises()
		server.writes[0]!.answer(server.writes[0]!.requests.map(({ assetId }) => ({ assetId, state: assetId === 'r2' ? 'failed' : 'written' })))
		await writing
		expect(trashed).toHaveBeenCalledExactlyOnceWith('family', new Map([['r1', TRASHED]]))
		server.candidates[1]!.answer([candidate('r1', { flag: 'rejected' }, TRASHED)])
		await flushPromises()
		expect(write.pending.value).toBe(0)

		write.restored(new Map([['r1', UNFLAGGED]]))
		server.candidates[2]!.answer([candidate('r1', {}, UNFLAGGED)])
		await flushPromises()
		expect(write.pending.value).toBe(0)
	})
})
