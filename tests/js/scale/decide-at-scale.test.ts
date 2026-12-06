// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CullWrite } from '../../../src/cull/cull-core.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useCullSteps } from '../../../src/cull/cull-core.ts'
import { useCullFlags } from '../../../src/cull/cull-flags.ts'
import { useCullWrites } from '../../../src/cull/cull-writes.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { pictureIndex } from '../../../src/logic/picture-index.ts'
import { PICTURE_CAP } from '../../../src/logic/picture-order.ts'
import { fakeFlags } from '../app-cull.ts'
import { countedArray, countedMap } from './counted.ts'
import { pairedPictures } from './scale-fixture.ts'

/** The most picture reads one decision may make through the write path, however many pictures are listed. */
const READS_PER_DECISION = 4
/** The most picture reads per decided picture a select-all may make. */
const READS_PER_PICTURE = 4

const listing = pairedPictures(PICTURE_CAP)

/** The folder cull's write path over the counted listing and its index, built once as for a listing: its steps, the flag saves and sidecar writes it sent, and its picture reads. */
function writePath() {
	const pictures = countedArray(listing)
	const index = countedMap(pictureIndex(listing))
	const flags = fakeFlags()
	const sidecarWrites: (readonly Picture<ListingEntry>[])[] = []
	const steps = useCullSteps({
		storedOf: () => UNDECIDED,
		write: (change) => store(change),
		effects: () => undefined,
	})
	const writes = useCullWrites(useCullFlags(flags.api), {
		read: async () => ({ decided: [], tagged: [], rows: new Map() }),
		write: async (written) => {
			sidecarWrites.push(written)
			return { written: written.length, failed: [] }
		},
		writeTags: async () => ({ written: 0, failed: [] }),
	}, { decisions: steps, pictureOf: (fileId) => index.value.get(fileId), writesThrough: () => true, writeFlags: () => true, onFlagsNotSaved: () => undefined })
	/** Hands a step's rows to the writes, as the cull does. */
	function store({ to, before, back }: CullWrite) {
		writes.write(to, before, back ? -1 : 1)
	}
	return { steps, saves: flags.saves, sidecarWrites, pictures, reads: () => pictures.reads() + index.reads() }
}

describe('deciding at the picture cap', () => {
	it('reads a bounded number of pictures to write one decision, not the whole listing', async () => {
		const { steps, saves, sidecarWrites, reads } = writePath()

		steps.decide({ kind: 'flag', flag: 'picked' }, [listing[PICTURE_CAP - 1]!])
		await flushPromises()

		expect(reads()).toBeLessThanOrEqual(READS_PER_DECISION)
		expect(saves).toHaveLength(1)
		expect(sidecarWrites).toEqual([[listing[PICTURE_CAP - 1]]])
	})

	it('sends one flag save and one sidecar write for a select-all, reading each picture a bounded number of times', async () => {
		const { steps, saves, sidecarWrites, pictures, reads } = writePath()

		steps.decide({ kind: 'flag', flag: 'rejected' }, pictures.value)
		await flushPromises()

		expect(reads()).toBeLessThanOrEqual(READS_PER_PICTURE * PICTURE_CAP)
		expect(saves.map((save) => save.length)).toEqual([2 * PICTURE_CAP])
		expect(sidecarWrites.map((written) => written.length)).toEqual([PICTURE_CAP])
	})
})
