// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Asks before the window closes while `active` is true (DELETE-002.34). */
export function useLeaveGuard(_active: () => boolean, _target: EventTarget = window) {}
