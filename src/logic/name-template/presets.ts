// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The template a move uses until the user sets one: the job code and the original number in the name (ADR 0064). */
export const DEFAULT_NAME_TEMPLATE = '{date:%Y}/{date:%Y-%m-%d}_{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number}.{ext}'

/** A preset of the name template; the settings and the move dialog word it. */
export type NameTemplatePreset = 'by-day-and-job' | 'by-job' | 'by-day' | 'job-and-number' | 'keep-names'

/** The presets in the order they are offered (`docs/dev/05-name-templates.md` Default and presets). */
export const NAME_TEMPLATE_PRESETS: readonly { readonly preset: NameTemplatePreset, readonly template: string }[] = [
	{ preset: 'by-day-and-job', template: DEFAULT_NAME_TEMPLATE },
	{ preset: 'by-job', template: '{job}/{date:%Y%m%d}_{job}_{number}.{ext}' },
	{ preset: 'by-day', template: '{date:%Y}/{date:%Y-%m-%d}/{date:%H%M%S}_{camera}_{name}.{ext}' },
	{ preset: 'job-and-number', template: '{job}/{job}_{seq:3}_{number}.{ext}' },
	{ preset: 'keep-names', template: '{name}.{ext}' },
]

/** The preset whose template this is, or null for the user's own. */
export function presetOf(template: string): NameTemplatePreset | null {
	return NAME_TEMPLATE_PRESETS.find((each) => each.template === template)?.preset ?? null
}
