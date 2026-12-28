// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Chromium without a GPU: WebGL2 is drawn in software, and only that; the page's own tiles would wait in the same queue (docs/dev/02-workflow.md §2.3). */
export const SOFTWARE_WEBGL = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-rasterization'] }
