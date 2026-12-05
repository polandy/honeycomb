// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarFailure, SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'
import type { XmpPacket, XmpTime } from '../../src/logic/xmp/model.ts'
import type * as Serialize from '../../src/logic/xmp/serialize.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useCull } from '../../src/cull/cull-flow.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { logger } from '../../src/shared/logger.ts'
import { useBundledSidecars } from '../../src/sidecars/sidecar-bundle.ts'
import { useSidecarSync } from '../../src/sidecars/sidecar-sync-run.ts'
import { ENTRIES, fakeFlags, fakeStorage, NO_SERIES, NO_TAGS, SAVED_SERIES, SET } from './app-cull.ts'
import { access } from './cull-sidecars-fake.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { CANONICAL_TIME, key, text } from './logic/xmp/xmp-builders.ts'

vi.mock('../../src/logic/xmp/serialize.ts', async (actual) => {
	const real = await actual<typeof Serialize>()
	// Writes every rating as one star, so no written sidecar reads back as merged.
	return { ...real, serializeXmp: (packet: XmpPacket, time: XmpTime) => real.serializeXmp({ ...packet, properties: new Map(packet.properties).set(key('xmp:Rating'), text('1')) }, time) }
})

describe('useCull: a sidecar that fails the self-check', () => {
	// spec: XMP-001.32
	it('takes the rating back, sends no save and logs the failure once with the file ids', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
		const saves: SidecarSaveItem[][] = []
		const failures: SidecarFailure[][] = []
		const sync = useSidecarSync({
			lookupSidecars: async () => [],
			lookupXmpCache: async () => [],
			saveXmpCache: async () => undefined,
			lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' as const })),
			saveSidecars: async (items) => {
				saves.push([...items])
				return items.map(() => ({ result: 'saved' as const, fileId: 50, etag: 'e', size: 1, mtime: 1 }))
			},
		}, () => CANONICAL_TIME, (failed) => failures.push([...failed]))
		const sidecars = useBundledSidecars(sync, fakeScheduler().schedule, () => () => {})
		const cull = useCull({
			hashImage: () => new Promise(() => undefined),
			saveVisualHashes: async () => undefined,
			measureImage: async () => ({ sharpness: 0, focusTile: 0 }),
			saveQualityValues: async () => undefined,
			wait: async () => {},
			warmPreviews: async () => undefined,
			flags: fakeFlags().api,
			lookupSeries: NO_SERIES,
			saveSeries: SAVED_SERIES,
			tags: NO_TAGS,
		}, fakeStorage(), () => DEFAULT_SETTINGS, sidecars)
		cull.open(SET, ENTRIES, access())
		await flushPromises()
		const picture = cull.pictures.value.find(({ baseName }) => baseName === 'IMG_2')!

		cull.decide({ kind: 'rating', rating: 2 }, [picture])
		await sidecars.flush()
		await flushPromises()

		expect(saves).toEqual([])
		expect(failures.flat().map(({ path, reason }) => [path, reason])).toEqual([['/Trip/B/IMG_2.JPG.xmp', 'selfCheck']])
		expect(cull.decisionOf(picture).rating).toBe(0)
		expect(error.mock.calls).toEqual([['A written sidecar does not read back as merged; it is not sent', { fileIds: [1] }]])
		error.mockRestore()
	})
})
