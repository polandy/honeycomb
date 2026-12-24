// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditStep } from '../logic/undo.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { CopyActions } from './edit-button.ts'
import type { CopySelection, EditClip } from './edit-clipboard.ts'
import type { EditContext } from './edit-context.ts'
import type { useEditSession } from './use-edit-session.ts'

import { computed, nextTick, shallowRef } from 'vue'
import { editStep } from '../logic/undo.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { nextBlockedText, pasteBlockedText } from './copy-entries.ts'
import { focusKeeper } from './copy-focus.ts'
import { copiedText, notPastedText, pastedText } from './copy-text.ts'
import { checkedCount, clipOf, copiedPhoto } from './edit-clipboard.ts'
import { pastedState, pasteEdit, undoable } from './paste-edit.ts'

/** The open edit whose settings are copied and pasted onto. */
interface CopiedEdit {
	readonly context: EditContext
	readonly edit: ReturnType<typeof useEditSession>
	readonly pictures: () => readonly Picture<ListingEntry>[]
	readonly index: () => number
	readonly mayEdit: (picture: Picture<ListingEntry>) => boolean
	/** Why no control changes the edit now, null while they do. */
	readonly waitText: () => string | null
	readonly screen: () => HTMLElement | null
	readonly say: (text: string) => void
	readonly sayError: (text: string) => void
	/** Keeps the step written on the next photo for the cull's undo, and takes the latest step back. */
	readonly note: (step: EditStep) => void
	readonly undo: () => void
}

/** Copy settings, Paste settings and Copy to next inside Edit, on the edit as it is now (EDIT-006). */
export function useEditCopy({ context, edit, pictures, index, mayEdit, waitText, screen, say, sayError, note, undo }: CopiedEdit) {
	const { clipboard } = context
	const source = shallowRef<{ readonly name: string, readonly edit: EditWrite } | null>(null)
	let giveFocusBack = (): void => undefined
	const pictureAt = (offset: number) => pictures()[index() + offset]

	/** Writes the shown edit's checked settings onto the next photo and keeps the undo step; null after saying why it failed. */
	async function writeNext(target: Picture<ListingEntry>, clip: EditClip): Promise<EditStep | null> {
		const result = await pasteEdit([target], clip, { context, mayWrite: () => true })
		const changes = undoable(result)
		const step = changes.length === 0 ? null : editStep(changes)
		if (step !== null) {
			note(step)
		}
		if (result.written.length === 0) {
			sayError(notPastedText(result.failed))
			return null
		}
		return step
	}

	/** Saves this photo, copies its checked settings to the next one and goes there (EDIT-006.10). */
	async function carry(from: Picture<ListingEntry>, target: Picture<ListingEntry>) {
		let done: { readonly step: EditStep, readonly clip: EditClip } | null = null
		await edit.step(1, async () => {
			const clip = clipOf(edit.edit.value!, from.baseName, clipboard.selection.value)
			const step = await writeNext(target, clip)
			if (step === null) {
				return false
			}
			done = { step, clip }
			return true
		})
		if (done === null) {
			return
		}
		const { step, clip } = done as { readonly step: EditStep, readonly clip: EditClip } // cast: set by the callback, which the compiler does not follow
		// The next photo opens with the coming render, which closes the messages of this one.
		await nextTick()
		edit.sayUntilChange(pastedText(clip, step.changes[0]!.after.source.kind), () => {
			undo()
			fireAndLog(edit.reopenAfter(context.flush()), 'open the photo again after an undo')
		})
	}

	const actions: CopyActions = {
		pasteBlocked: computed(() => pasteBlockedText(clipboard)),
		nextBlocked: computed(() => nextBlockedText(clipboard, pictureAt(1), mayEdit)),
		copy: () => {
			const now = edit.edit.value
			if (now !== null && waitText() === null) {
				giveFocusBack = focusKeeper(screen)
				edit.session.gestureEnd()
				source.value = { name: pictureAt(0)!.baseName, edit: edit.edit.value! }
			}
		},
		paste: () => {
			const clip = clipboard.clip.value
			const now = edit.edit.value
			if (clip !== null && now !== null && waitText() === null) {
				const moved = edit.session.paste((from) => pastedState(from, now.size, now.source, clip))
				edit.sayUntilChange(pastedText(clip, now.source.kind), moved ? edit.session.undo : undefined)
			}
		},
		copyNext: () => {
			const [from, target] = [pictureAt(0), pictureAt(1)]
			if (from !== undefined && target !== undefined && waitText() === null && actions.nextBlocked.value === null) {
				fireAndLog(carry(from, target), 'save and copy settings to the next photo')
			}
		},
	}

	/** Closes the dialog and gives the focus back. */
	function close() {
		source.value = null
		giveFocusBack()
	}

	return {
		actions,
		/** The photo the dialog copies from, null while it is closed. */
		photo: computed(() => (source.value === null ? null : copiedPhoto(source.value.edit, source.value.name))),
		selection: clipboard.selection,
		close,
		/** Copies the checked settings (EDIT-006.5). */
		confirm: (selection: CopySelection) => {
			const from = source.value
			if (from !== null) {
				clipboard.copy(from.edit, from.name, selection)
				say(copiedText(checkedCount(selection, from.edit.source.kind), from.name))
				close()
			}
		},
	}
}
