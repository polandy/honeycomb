// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { contrast } from './contrast.ts'
import { endPoints } from './end-points.ts'
import { exposure } from './exposure.ts'
import { toneRegions } from './tone-regions.ts'

/** Every adjustment, in pipeline order. */
export const adjustments: readonly Adjustment[] = [exposure, toneRegions, endPoints, contrast]
