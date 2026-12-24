// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { contrast } from './contrast.ts'
import { endPoints } from './end-points.ts'
import { exposure } from './exposure.ts'
import { grayscale } from './grayscale.ts'
import { toneRegions } from './tone-regions.ts'
import { vibrance } from './vibrance.ts'
import { whiteBalance } from './white-balance.ts'

/** Every adjustment, in pipeline order. */
export const adjustments: readonly Adjustment[] = [whiteBalance, exposure, toneRegions, endPoints, contrast, vibrance, grayscale]
