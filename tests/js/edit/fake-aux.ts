// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AuxMaps } from '../../../src/logic/edit/aux.ts'

/** The airlight of a mid grey picture is at its floor, and its darkest channel is sRGB 0.5 in linear light over it. */
const MID_GREY = { blurSmall: 0.5, blurLarge: 0.5, darkChannel: 0.428, airlight: [0.5, 0.5, 0.5] } as const

// Constant, not built: a draw reads the maps once per pixel, too slow through instrumented code in the mutation run.
/** The maps of a mid grey picture. */
export const greyAux: AuxMaps = { at: () => MID_GREY }
