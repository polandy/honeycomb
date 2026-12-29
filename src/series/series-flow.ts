// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { QualityApi } from '../hashes/quality-values.ts'
import type { VisualHashApi } from '../hashes/visual-hashes.ts'
import type { Decision } from '../logic/decision.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { StoredRows } from '../logic/stored-series.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'

import { computed } from 'vue'
import { useQualityValues } from '../hashes/quality-values.ts'
import { useVisualHashes } from '../hashes/visual-hashes.ts'
import { UNDECIDED } from '../logic/decision.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { isListingPicture } from '../logic/listing.ts'
import { allSeries, findSeries, openSeries, rejectedWithSeries, seriesCandidates, seriesMembers } from '../logic/series.ts'
import { splitByStoredRows } from '../logic/stored-series.ts'

/** The series of the cull's pictures, stored and automatic, the visual hashes the automatic ones are formed by and their members' quality values. */
export function useSeries(api: VisualHashApi & QualityApi, storage: BrowserStorage, pictures: () => readonly Picture<ListingEntry>[], decisionOf: (picture: Picture<ListingEntry>) => Decision, storedRows: () => StoredRows) {
	const hashes = useVisualHashes(api, storage, pictures)
	const split = computed(() => splitByStoredRows(pictures(), storedRows()))
	const candidates = computed(() => seriesCandidates(split.value.loose, hashes.hashOf))
	const everySeries = computed(() => allSeries(candidates.value, decisionOf, hashes.hashOf, split.value.stored))
	const series = computed(() => findSeries(everySeries.value, decisionOf))
	// Rejected pictures leave a series, so the whole one is formed as if nothing were decided.
	const wholeSeries = computed(() => allSeries(candidates.value, () => UNDECIDED, hashes.hashOf, split.value.stored))
	const quality = useQualityValues(api, () => everySeries.value.flatMap(({ members }) => members.map(imageMember)), () => !hashes.pending.value)
	return {
		series,
		everySeries,
		rejectedWithSeries: computed(() => rejectedWithSeries(wholeSeries.value, decisionOf)),
		seriesOf: computed(() => seriesMembers(everySeries.value)),
		openSeries: computed(() => openSeries(everySeries.value, (picture) => hashes.stateOf(picture) === 'pending')),
		holdHashes: hashes.hold,
		hashesPending: hashes.pending,
		hashProgress: hashes.progress,
		/** The quality value of the picture's shown member, or null while it has none (SERIES-006). */
		qualityOf: (picture: Picture<SourceEntry>) => (isListingPicture(picture) ? quality.qualityOf(imageMember(picture)) : null),
	}
}
