// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SeriesCompareContext } from './series-compare.ts'

import { pictureCaptureTime } from '../logic/series.ts'
import { useSeriesCompare } from './series-compare.ts'

/** The series compare over the cull's pictures, which name and time the two-photo compare by their files. */
export function useCullCompare(context: Omit<SeriesCompareContext<Picture<ListingEntry>>, 'captureTime' | 'nameOf'>) {
	return useSeriesCompare({ ...context, captureTime: pictureCaptureTime, nameOf: (picture) => picture.baseName })
}
