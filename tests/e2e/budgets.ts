// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The budgets of `docs/dev/plan.md` in ms, reported beside the measured times; e2e asserts their causes, not a wall clock. */
export const PLAN_BUDGET_MS = {
	prefetchedLoupe: 100,
	sharpRendered: 500,
} as const
