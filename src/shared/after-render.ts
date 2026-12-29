// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The `flush` of a watcher that runs after the render and every other watcher of the same change. */
export const AFTER_RENDER = 'post'

/** The `flush` of a watcher that runs before anything else hears of the change. */
export const AT_THE_CHANGE = 'sync'
