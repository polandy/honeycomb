// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { QualityApi } from '../hashes/quality-values.ts'
import type { VisualHashApi } from '../hashes/visual-hashes.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { LookupSeries, SaveSeries } from '../series/stored-series-run.ts'
import type { WarmPreviews } from '../shared/preview-warmer.ts'
import type { CullTagsApi } from './cull-tags.ts'
import type { FlagApi } from './flags-api.ts'

/** The server calls the cull makes, the visual hashing of its previews and the measuring of its series' photos. */
export interface CullApi extends VisualHashApi, QualityApi {
	readonly warmPreviews: WarmPreviews
	readonly flags: FlagApi
	readonly lookupSeries: LookupSeries
	readonly saveSeries: SaveSeries
	readonly tags: CullTagsApi
	/** Whether the picture has an edit, for the filter *Edited* (EDIT-007.4). */
	readonly isEdited?: (picture: Picture<SourceEntry>) => boolean
}
