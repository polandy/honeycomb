// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditChange, EditStep } from '../logic/undo.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { CopyActions } from './edit-button.ts'
import type { EditClip } from './edit-clipboard.ts'
import type { PasteResult } from './paste-edit.ts'

import { computed, ref, shallowRef } from 'vue'
import { editStep } from '../logic/undo.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { sidecarFailureReason } from '../sidecars/sidecar-text.ts'
import { nextBlockedText, pasteBlockedText } from './copy-entries.ts'
import { focusKeeper } from './copy-focus.ts'
import { copiedText, nothingCopiedText, notPastedText, pastedText } from './copy-text.ts'
import { checkedCount, clipOf, copiedPhoto } from './edit-clipboard.ts'
import { useEditContext } from './edit-context.ts'
import { photoNotLoadedText, savingText } from './edit-text.ts'
import { pasteEdit, undoable } from './paste-edit.ts'

/** The loupe whose photos are copied and pasted onto. */
interface CopiedLoupe {
	readonly shown: () => { readonly pictures: readonly Picture<ListingEntry>[], readonly index: number } | null
	readonly mayEdit: (picture: Picture<ListingEntry>) => boolean
	readonly element: () => HTMLElement | null
	readonly page: (index: number) => void
	readonly say: (text: string, action?: ToastAction | null) => unknown
	readonly sayError: (text: string, action?: ToastAction | null) => unknown
	/** Keeps the step for the cull's undo. */
	readonly note: (step: EditStep) => void
	/** Takes the latest step back and shows its photo. */
	readonly undo: () => void
}

type Tried = PasteResult['tried']

/** Copy settings, Paste settings and Copy to next on the loupe's photo, each paste saved at once (EDIT-006). */
export function useLoupeCopy({ shown, mayEdit, element, page, say, sayError, note, undo }: CopiedLoupe) {
	const context = useEditContext()
	const source = shallowRef<{ readonly name: string, readonly edit: EditWrite } | null>(null)
	const isBusy = ref(false)
	let giveFocusBack = (): void => undefined
	const pictureAt = (offset: number) => {
		const now = shown()
		return now?.pictures[now.index + offset]
	}
	const undoAction = (): ToastAction => ({ label: t('honeycomb', 'Undo'), run: undo })

	/** Runs one action at a time, with the entries blocked meanwhile. */
	function busy(work: () => Promise<void>, what: string) {
		if (!isBusy.value) {
			isBusy.value = true
			fireAndLog(work().finally(() => (isBusy.value = false)), what)
		}
	}

	/** The saved edit of a photo, null after saying why it cannot be read. */
	async function editOf(picture: Picture<ListingEntry>): Promise<EditWrite | null> {
		try {
			const answer = await context!.read(picture)
			if ('edit' in answer) {
				return answer.edit
			}
			sayError(sidecarFailureReason(answer.failed))
		} catch (error) {
			sayError(photoNotLoadedText())
			throw error
		}
		return null
	}

	/** Pastes onto one photo and saves it; answers the change, null after saying why it failed, with `again` for the failed write. */
	async function pasteOnto(picture: Picture<ListingEntry>, clip: EditClip, before: Tried, again: (tried: Tried) => void): Promise<EditChange | null> {
		const { written, failed, tried } = await pasteEdit([picture], clip, { context: context!, mayWrite: () => true, tried: before })
		const changes = undoable({ written, tried: tried.filter((each) => !before.includes(each)) })
		if (changes.length > 0) {
			note(editStep(changes))
		}
		const [change] = written
		if (change === undefined) {
			sayError(notPastedText(failed), { label: t('honeycomb', 'Try again'), run: () => again(tried) })
			return null
		}
		return change
	}

	/** Pastes the copied settings onto a photo. */
	function pasteTo(picture: Picture<ListingEntry>, clip: EditClip, before: Tried = []) {
		busy(async () => {
			const change = await pasteOnto(picture, clip, before, (tried) => pasteTo(picture, clip, tried))
			if (change !== null) {
				say(pastedText(clip, change.after.source.kind), undoAction())
			}
		}, 'paste settings onto the photo')
	}

	/** Copies the shown photo's checked settings to the next one and shows that (EDIT-006.10). */
	function carry(from: Picture<ListingEntry>, to: Picture<ListingEntry>, before: Tried = []) {
		busy(async () => {
			const edit = await editOf(from)
			if (edit === null) {
				return
			}
			const clip = clipOf(edit, from.baseName, context!.clipboard.selection.value)
			const change = await pasteOnto(to, clip, before, (tried) => carry(from, to, tried))
			if (change !== null) {
				// The person may have paged on while it was written.
				if (pictureAt(0) === from) {
					page(shown()!.index + 1)
				}
				say(pastedText(clip, change.after.source.kind), undoAction())
			}
		}, 'copy settings to the next photo')
	}

	const isOffered = () => {
		const picture = pictureAt(0)
		return context !== null && picture !== undefined && mayEdit(picture)
	}
	/** Runs a key's action; false where nothing is offered, so the key does nothing. */
	const byKey = (act: () => void) => () => {
		const offered = isOffered()
		if (offered) {
			act()
		}
		return offered
	}
	const waitText = () => (isBusy.value ? savingText() : null)
	const actions: CopyActions = {
		pasteBlocked: computed(() => (context === null ? nothingCopiedText() : waitText() ?? pasteBlockedText(context.clipboard))),
		nextBlocked: computed(() => (context === null ? nothingCopiedText() : waitText() ?? nextBlockedText(context.clipboard, pictureAt(1), mayEdit))),
		copy: () => {
			const picture = pictureAt(0)
			if (picture !== undefined && isOffered()) {
				giveFocusBack = focusKeeper(element)
				busy(async () => {
					const edit = await editOf(picture)
					source.value = edit === null ? null : { name: picture.baseName, edit }
				}, 'read the settings to copy')
			}
		},
		paste: () => {
			const picture = pictureAt(0)
			const clip = context?.clipboard.clip.value ?? null
			if (picture !== undefined && clip !== null && isOffered()) {
				pasteTo(picture, clip)
			}
		},
		copyNext: () => {
			const [from, to] = [pictureAt(0), pictureAt(1)]
			if (from !== undefined && to !== undefined && isOffered() && actions.nextBlocked.value === null) {
				carry(from, to)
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
		selection: computed(() => context?.clipboard.selection.value ?? new Set<string>()),
		close,
		/** Copies the checked settings (EDIT-006.5). */
		confirm: (selection: ReadonlySet<string>) => {
			const from = source.value
			if (from !== null) {
				context!.clipboard.copy(from.edit, from.name, selection)
				say(copiedText(checkedCount(selection, from.edit.source.kind), from.name))
				close()
			}
		},
		/** The keys of the loupe. */
		keys: {
			'copy-settings': byKey(actions.copy),
			'paste-settings': byKey(actions.paste),
		},
	}
}
