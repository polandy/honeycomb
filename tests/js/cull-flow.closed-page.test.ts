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

describe('useCull: a sidecar written after a take-over the server did not save', () => {
	// spec: XMP-003.62
	it('keeps the pick made elsewhere at the next visit when the photo was rated after the failure', async () => {
		const server = sidecarServer({ flag: 'rejected' }, [stored(1, 'rejected')])
		const { save } = server.flags.api
		server.changeElsewhere({ flag: 'picked' })
		server.flags.api.save = async () => Promise.reject(new Error('locked'))
		const first = server.visit()
		await flushPromises()

		first.cull.decide({ kind: 'rating', rating: 2 }, [first.picture()])
		await first.sidecars.flush()
		await flushPromises()
		expect(server.stated()).toMatchObject({ flag: 'picked', rating: 2 })
		expect(server.flags.etagSaves.flat()).toEqual([])

		server.flags.api.save = save
		const second = server.visit()
		await flushPromises()

		expect(second.shown()).toMatchObject({ flag: 'picked', rating: 2 })
		expect(server.stated().flag).toBe('picked')
	})

	// spec: XMP-003.62
	it('keeps the pick made elsewhere when the photo was rated before the take-over failed', async () => {
		const server = sidecarServer({ flag: 'rejected' }, [stored(1, 'rejected')])
		const { save } = server.flags.api
		server.changeElsewhere({ flag: 'picked' })
		let fail = () => {}
		server.flags.api.save = () => new Promise((_, reject) => {
			fail = () => reject(new Error('locked'))
		})
		const first = server.visit()
		await flushPromises()

		first.cull.decide({ kind: 'rating', rating: 2 }, [first.picture()])
		await first.sidecars.flush()
		fail()
		await flushPromises()
		expect(server.stated()).toMatchObject({ flag: 'picked', rating: 2 })

		server.flags.api.save = save
		const second = server.visit()
		await flushPromises()

		expect(second.shown()).toMatchObject({ flag: 'picked', rating: 2 })
		expect(server.stated().flag).toBe('picked')
	})

	// spec: XMP-003.45, XMP-003.62
	it('names the member again once a flag of the photo was saved', async () => {
		const server = sidecarServer({ flag: 'rejected' }, [stored(1, 'rejected')])
		const { save } = server.flags.api
		server.changeElsewhere({ flag: 'picked' })
		let locked = true
		server.flags.api.save = async (items, options) => (locked ? Promise.reject(new Error('locked')) : save(items, options))
		const { cull, sidecars, picture } = server.visit()
		await flushPromises()
		locked = false

		cull.decide({ kind: 'flag', flag: 'unflagged' }, [picture()])
		await sidecars.flush()
		await flushPromises()
		cull.decide({ kind: 'rating', rating: 2 }, [picture()])
		await sidecars.flush()
		await flushPromises()

		expect(server.saves.at(-1)!.map(({ members }) => members)).toEqual([[1]])
		expect(server.flags.etagSaves.at(-1)).toEqual([{ fileId: 1, sidecarEtag: 'E4' }])
	})
})
