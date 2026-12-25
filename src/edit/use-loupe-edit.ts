// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { CopyActions } from './edit-button.ts'

import { computed, nextTick, ref, watch } from 'vue'
import { provideEditEntry } from './edit-button.ts'
import { useEditContext } from './edit-context.ts'

/** The loupe Edit opens from. */
interface EditedLoupe {
	/** The loupe's pictures and the shown one's index; null while it is closed. */
	readonly shown: () => { readonly pictures: readonly Picture<ListingEntry>[], readonly index: number } | null
	/** Whether the shown pictures allow editing at all. */
	readonly offers: () => boolean
	/** Whether the user may edit the picture (EDIT-004.2). */
	readonly mayEdit: (picture: Picture<ListingEntry>) => boolean
	/** Whether the ⋮ menu holds *Edit*. */
	readonly inMenu: Readonly<Ref<boolean>>
	/** Copy and paste of the shown photo's settings. */
	readonly copying: CopyActions
	/** Opens the dialog of *Export* on the shown photo. */
	readonly exportCopy: () => void
	/** The loupe's element, null while it is closed. */
	readonly element: () => HTMLElement | null
}

/** Edit over the loupe: whether it is open, and the way in for the loupe's controls. */
export function useLoupeEdit({ shown, offers, mayEdit, inMenu, copying, exportCopy, element }: EditedLoupe) {
	const context = useEditContext()
	const isAsked = ref(false)
	const picture = computed(() => {
		const now = shown()
		return now === null ? undefined : now.pictures[now.index]
	})
	const offered = computed(() => context !== null && offers())
	const editable = computed(() => offered.value && picture.value !== undefined && mayEdit(picture.value))
	/** Edit closes on a photo that cannot be edited (EDIT-004.11). */
	const isOpen = computed(() => isAsked.value && editable.value)

	/** Opens Edit on the shown photo; false where it is not offered. */
	function open(): boolean {
		isAsked.value = editable.value
		return editable.value
	}

	watch(editable, (can) => {
		isAsked.value = isAsked.value && can
	})
	watch(isOpen, async (on) => {
		if (!on) {
			await nextTick()
			const loupe = element()
			const back = loupe?.querySelector<HTMLElement>('[data-edit-button]') ?? loupe
			back?.focus()
		}
	})
	provideEditEntry({ offered, editable, inMenu, copying, open: () => void open(), exportCopy })

	return {
		context,
		isOpen,
		open,
		close: () => {
			isAsked.value = false
		},
	}
}
