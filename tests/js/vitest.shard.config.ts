// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from 'vitest/config'
import base from '../../vitest.config.ts'

// One CI shard covers only a part, so the floors are read on the merged report (scripts/vitest-merge.sh).
export default defineConfig({
	...base,
	test: {
		...base.test,
		reporters: ['default', 'blob'],
		coverage: { ...base.test?.coverage, reporter: [], thresholds: undefined },
	},
})
