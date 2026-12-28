// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { contrast } from './contrast.ts'
import { dehaze } from './dehaze.ts'
import { endPoints } from './end-points.ts'
import { exposure } from './exposure.ts'
import { grayscale } from './grayscale.ts'
import { localContrast } from './local-contrast.ts'
import { sharpen } from './sharpen.ts'
import { toneRegions } from './tone-regions.ts'
import { vibrance } from './vibrance.ts'
import { vignette } from './vignette.ts'
import { whiteBalance } from './white-balance.ts'

/** Every adjustment, in pipeline order. */
export const adjustments: readonly Adjustment[] = [
	whiteBalance,
	dehaze,
	exposure,
	toneRegions,
	endPoints,
	contrast,
	localContrast,
	sharpen,
	vibrance,
	grayscale,
	vignette,
]
