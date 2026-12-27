// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { stored } from './app-cull.ts'
import { sidecarServer } from './sidecar-server-fake.ts'

describe('useCull: a page closed while a sidecar is written', () => {
	// spec: XMP-003.45, XMP-008.27
	it('keeps the last flag at the next visit when the answer of the sidecar save never came', async () => {
		const server = sidecarServer({ flag: 'rejected' }, [stored(1, 'rejected')])
		const first = server.visit()
		await flushPromises()
		server.state.mode = 'lose'
		first.cull.decide({ kind: 'flag', flag: 'picked' }, [first.picture()])
		first.sidecars.leave(null)
		await flushPromises()
		expect(server.stated().flag).toBe('picked')
		first.cull.decide({ kind: 'flag', flag: 'rejected' }, [first.picture()])
		await flushPromises()

		server.state.mode = 'answer'
		const second = server.visit()
		await flushPromises()

		expect(second.shown().flag).toBe('rejected')
		expect(server.stated().flag).toBe('rejected')
	})

	// spec: XMP-003.45
	it('still takes over a flag another program changed after the lost answer', async () => {
		const server = sidecarServer({ flag: 'rejected' }, [stored(1, 'rejected')])
		const first = server.visit()
		await flushPromises()
		server.state.mode = 'lose'
		first.cull.decide({ kind: 'keepRaw' }, [first.picture()])
		first.cull.decide({ kind: 'rating', rating: 2 }, [first.picture()])
		first.sidecars.leave(null)
		await flushPromises()
		server.changeElsewhere({ flag: 'picked' })

		server.state.mode = 'answer'
		const second = server.visit()
		await flushPromises()

		expect(second.shown()).toMatchObject({ flag: 'picked', rating: 2 })
	})

	// spec: XMP-003.45
	it('records no ETag again that the save already recorded', async () => {
		const server = sidecarServer({ flag: 'rejected' }, [stored(1, 'rejected')])
		const { cull, sidecars, picture } = server.visit()
		await flushPromises()

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture()])
		await sidecars.flush()
		await flushPromises()

		expect(server.saves.map((items) => items.map(({ members }) => members))).toEqual([[[1]]])
		expect(server.flags.etagSaves).toEqual([[{ fileId: 1, sidecarEtag: 'E2' }]])
		expect(cull.pendingFlags.value).toBe(0)
	})
})
