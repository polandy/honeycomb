// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FilePreset, FolderPreset } from '../logic/name-template/patterns.ts'
import type { Settings } from '../logic/settings.ts'

import { computed, ref } from 'vue'
import { addJobToName, insertToken } from '../logic/name-template/edit.ts'
import { checkPatterns, FILE_PRESETS, filePresetOf, FOLDER_PRESETS, folderPresetOf, joinTemplate, splitTemplate } from '../logic/name-template/patterns.ts'

/** The move dialog's folder and file patterns: presets or the user's own, edited per move and remembered on request (MOVE-004.25, .26). */
export function useMoveTemplate(settings: () => Settings) {
	const folder = ref('')
	const file = ref('')
	const folderEdited = ref(false)
	const fileEditing = ref(false)
	const remember = ref(true)
	const checked = computed(() => checkPatterns(folder.value, file.value))
	const joined = computed(() => joinTemplate(folder.value, file.value))
	return {
		folder: computed(() => folder.value),
		file: computed(() => file.value),
		folderChosen: computed<FolderPreset | 'custom'>(() => (folderEdited.value ? 'custom' : folderPresetOf(folder.value))),
		fileChosen: computed<FilePreset | 'custom'>(() => (fileEditing.value ? 'custom' : filePresetOf(file.value))),
		remember,
		template: computed(() => checked.value.template),
		usesJob: computed(() => checked.value.usesJob),
		folderProblem: computed(() => checked.value.folder),
		fileProblem: computed(() => checked.value.file),
		/** Starts a move with the stored template split into its patterns, their presets chosen. */
		reset: () => {
			const split = splitTemplate(settings().moveTemplate)
			folder.value = split.folder
			file.value = split.file
			folderEdited.value = false
			fileEditing.value = false
			remember.value = true
		},
		/** Takes the folder preset's pattern. */
		chooseFolder: (preset: FolderPreset) => {
			folder.value = FOLDER_PRESETS.find((each) => each.preset === preset)!.pattern
			folderEdited.value = false
		},
		/** Takes the file preset's pattern. */
		chooseFile: (preset: FilePreset) => {
			file.value = FILE_PRESETS.find((each) => each.preset === preset)!.pattern
			fileEditing.value = false
		},
		/** Opens the editor on the current file pattern. */
		customFile: () => {
			fileEditing.value = true
		},
		/** Takes the typed file pattern. */
		typeFile: (typed: string) => {
			file.value = typed
		},
		/** Takes the typed folder pattern. */
		typeFolder: (typed: string) => {
			folder.value = typed
			folderEdited.value = true
		},
		/** Puts the token at the caret of the file pattern, never after `.{ext}`; returns the caret after it. */
		insertFile: (token: string, caret: number): number => {
			const inserted = insertToken(file.value, caret, token)
			file.value = inserted.text
			return inserted.caret
		},
		/** Puts the token at the caret of the folder pattern; returns the caret after it. */
		insertFolder: (token: string, caret: number): number => {
			const at = Math.min(Math.max(caret, 0), folder.value.length)
			folder.value = folder.value.slice(0, at) + token + folder.value.slice(at)
			folderEdited.value = true
			return at + token.length
		},
		/** Puts `_{job}` before `.{ext}` of the file pattern (MOVE-005.5). */
		addJob: () => {
			file.value = addJobToName(file.value)
		},
		/** The settings change that remembers the joined template: none when the switch is off, it is invalid or unchanged. */
		remembered: (): Partial<Settings> => (remember.value && checked.value.template !== null && joined.value !== settings().moveTemplate ? { moveTemplate: joined.value } : {}),
	}
}
