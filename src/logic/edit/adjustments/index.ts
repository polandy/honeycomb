// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { contrast } from './contrast.ts'
import { exposure } from './exposure.ts'

/** Every adjustment, in pipeline order. */
export const adjustments: readonly Adjustment[] = [exposure, contrast]
