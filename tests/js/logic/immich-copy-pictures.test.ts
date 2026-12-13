// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { copySources } from '../../../src/logic/immich-copy-pictures.ts'
import { at, decided, factMap, facts, selected } from './immich-copy-fixtures.ts'

const ALL = { motion: true, rejects: false }

describe('copySources', () => {
	// spec: IMMICH-008.8
	it('makes a RAW and a JPEG of one base name, second and camera one pair, the RAW first, with the decided member\'s decision', () => {
		const known = factMap(
			facts('j', 'DSCF1234.JPG', '2026-08-01T09:02:11', { model: 'X-T5', size: 12 }),
			facts('r', 'DSCF1234.RAF', '2026-08-01T09:02:11', { model: 'X-T5', size: 52 }),
		)

		const { sources, pairs } = copySources(selected('j', ['r', { flag: 'picked', rating: 4 }]), known, ALL)

		expect(pairs).toBe(1)
		expect(sources).toEqual([{
			key: 'r',
			names: ['DSCF1234.RAF', 'DSCF1234.JPG'],
			members: [{ assetId: 'r', extension: 'RAF', size: 52, checksum: 'sum-r' }, { assetId: 'j', extension: 'JPG', size: 12, checksum: 'sum-j' }],
			facts: { baseName: 'DSCF1234', captureTime: at('2026-08-01T09:02:11'), mtime: at('2026-08-01T09:02:11'), mtimeOffsetMinutes: 0, make: 'Google', model: 'X-T5' },
			decision: decided({ flag: 'picked', rating: 4 }),
			pair: true,
			bytes: 64,
		}])
	})

	// spec: IMMICH-008.8
	it('keeps two phones of the same second, or a RAW of another second, as single photos', () => {
		const known = factMap(
			facts('a', 'IMG_0123.JPG', '2026-07-31T10:15:00', { model: 'iPhone 15' }),
			facts('b', 'IMG_0123.HEIC', '2026-07-31T10:15:00', { model: 'Pixel 9 Pro' }),
			facts('c', 'DSCF1.RAF', '2026-07-31T10:15:01'),
			facts('d', 'DSCF1.JPG', '2026-07-31T10:15:02'),
		)

		const { sources, pairs } = copySources(selected('a', 'b', 'c', 'd'), known, ALL)

		expect(pairs).toBe(0)
		expect(sources.map(({ key, pair }) => [key, pair])).toEqual([['b', false], ['a', false], ['c', false], ['d', false]])
	})

	// spec: IMMICH-008.9
	it('takes a live photo\'s motion part along under the still\'s values, and leaves it while the switch is off', () => {
		const known = factMap(
			facts('s', 'IMG_4402.HEIC', '2026-08-01T18:30:05', { kind: 'live', motionId: 'm', size: 22 }),
			facts('m', 'IMG_4402.MOV', '2026-08-01T18:30:05', { kind: 'video', size: 46 }),
		)

		const withMotion = copySources(selected('s'), known, ALL).sources[0]!
		const without = copySources(selected('s'), known, { motion: false, rejects: false }).sources[0]!

		expect(withMotion.members.map(({ assetId, extension }) => `${assetId}.${extension}`)).toEqual(['s.HEIC', 'm.MOV'])
		expect(withMotion.bytes).toBe(68)
		expect(without.members.map(({ assetId }) => assetId)).toEqual(['s'])
		expect(without.bytes).toBe(22)
	})

	// spec: IMMICH-008.1
	it('leaves rejected photos out by default and counts them, the switch takes them in', () => {
		const known = factMap(facts('a', 'A.jpg', '2026-07-31T10:00:00'), facts('r', 'R.jpg', '2026-07-31T10:00:01'))
		const assets = selected('a', ['r', { flag: 'rejected' }])

		const left = copySources(assets, known, ALL)
		const taken = copySources(assets, known, { motion: true, rejects: true })

		expect([left.sources.map(({ key }) => key), left.rejected]).toEqual([['a'], 1])
		expect([taken.sources.map(({ key }) => key), taken.rejected]).toEqual([['a', 'r'], 0])
	})

	it('counts a selected asset Immich no longer holds as missing and orders the rest by capture time', () => {
		const known = factMap(facts('late', 'B.jpg', '2026-07-31T12:00:00'), facts('early', 'A.jpg', '2026-07-31T08:00:00'), facts('tie', 'C.jpg', '2026-07-31T12:00:00'))

		const { sources, missing } = copySources(selected('late', 'gone', 'tie', 'early'), known, ALL)

		expect(missing).toBe(1)
		expect(sources.map(({ key }) => key)).toEqual(['early', 'late', 'tie'])
	})

	it('keeps two videos of the same name and second apart', () => {
		const known = factMap(facts('v1', 'clip.mp4', '2026-07-31T08:00:00', { kind: 'video' }), facts('v2', 'clip.MP4', '2026-07-31T08:00:00', { kind: 'video' }))

		expect(copySources(selected('v1', 'v2'), known, ALL).sources).toHaveLength(2)
	})

	it('takes an empty selection to no picture', () => {
		expect(copySources([], new Map(), ALL)).toEqual({ sources: [], rejected: 0, pairs: 0, missing: 0 })
	})
})
