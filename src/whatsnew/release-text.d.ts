// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** The text of a Markdown file, built into the bundle. */
declare module '*.md?raw' {
	const text: string
	export default text
}
