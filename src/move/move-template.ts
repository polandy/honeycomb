// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NameTemplatePreset } from '../logic/name-template/presets.ts'
import type { Settings } from '../logic/settings.ts'

import { computed, ref } from 'vue'
import { addJobToName, insertToken } from '../logic/name-template/edit.ts'
import { parseNameTemplate } from '../logic/name-template/parse.ts'
import { NAME_TEMPLATE_PRESETS, presetOf } from '../logic/name-template/presets.ts'

/** The move dialog's name template: a preset or the user's own, edited per move and remembered on request (MOVE-004.25, .26). */
export function useMoveTemplate(settings: () => Settings) {
	const text = ref('')
	const editing = ref(false)
	const remember = ref(true)
	const parsed = computed(() => parseNameTemplate(text.value))
	const chosen = computed<NameTemplatePreset | 'custom'>(() => (editing.value ? 'custom' : presetOf(text.value) ?? 'custom'))
	return {
		text: computed(() => text.value),
		chosen,
		remember,
		template: computed(() => (parsed.value.ok ? parsed.value.template : null)),
		problem: computed(() => (parsed.value.ok ? null : { problem: parsed.value.problem, column: parsed.value.column })),
		/** Starts a move with the stored template, its preset chosen. */
		reset: () => {
			text.value = settings().moveTemplate
			editing.value = false
			remember.value = true
		},
		/** Takes the preset's template. */
		choose: (preset: NameTemplatePreset) => {
			text.value = NAME_TEMPLATE_PRESETS.find((each) => each.preset === preset)!.template
			editing.value = false
		},
		/** Opens the editor on the current template. */
		custom: () => {
			editing.value = true
		},
		/** Takes the typed template. */
		type: (typed: string) => {
			text.value = typed
		},
		/** Puts the token at the caret, never after `.{ext}`; returns the caret after it. */
		insert: (token: string, caret: number): number => {
			const inserted = insertToken(text.value, caret, token)
			text.value = inserted.text
			return inserted.caret
		},
		/** Puts `_{job}` before `.{ext}` (MOVE-005.5). */
		addJob: () => {
			text.value = addJobToName(text.value)
		},
		/** The settings change that remembers the template: none when the switch is off, it is invalid or unchanged. */
		remembered: (): Partial<Settings> => (remember.value && parsed.value.ok && text.value !== settings().moveTemplate ? { moveTemplate: text.value } : {}),
	}
}

/** The move dialog's name template. */
export type MoveTemplate = ReturnType<typeof useMoveTemplate>
