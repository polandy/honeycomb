// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { EVERY, keepsRowWhole, SMALL } from './loupe-header-devices.ts'
import { withHeaderPhotos } from './loupe-header.ts'

withHeaderPhotos()

keepsRowWhole([
	{ ...EVERY, name: 'on a small landscape tablet', touch: true, sizes: [[1080, 810], [1024, 768], [952, 427]] },
	{ ...EVERY, name: 'on a phone', touch: true, sizes: [[412, 915], [390, 844], [360, 740]] },
	{ ...EVERY, name: 'on a phone with a wide font', touch: true, views: ['Cull'], languages: ['German'], wideFont: true, sizes: [[412, 915], [360, 740]] },
	{ ...SMALL, name: 'with a mouse in a small window', touch: false, overPanel: 844, sizes: [[907, 800], [901, 700], [844, 390]] },
	{ ...SMALL, name: 'with a mouse in a smaller window', touch: false, overPanel: 844, sizes: [[812, 375], [740, 360], [667, 375]] },
	{ ...SMALL, name: 'on touch in a small window', touch: true, overPanel: 907, sizes: [[907, 800], [901, 700], [844, 390]] },
	{ ...SMALL, name: 'on touch in a smaller window', touch: true, overPanel: 907, sizes: [[812, 375], [740, 360], [667, 375]] },
])
