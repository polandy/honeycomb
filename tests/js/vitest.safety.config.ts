// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from 'vitest/config'
import base from '../../vitest.config.ts'

// The scoped Stryker run (stryker-safety.config.json) tests only the unit tests of the code it mutates.
export default defineConfig({
	...base,
	test: {
		...base.test,
		include: ['tests/js/logic/xmp/**/*.test.ts', 'tests/js/logic/save-queue.test.ts', 'tests/js/logic/picture-bundle.test.ts'],
	},
})
