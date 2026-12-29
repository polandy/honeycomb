// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { Flag } from '../logic/decision.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { LoupeBarControls } from '../logic/loupe-bar.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Writability } from '../logic/writability.ts'
import type { PhotoLoupeProps } from './photo-loupe-props.ts'

import { computed, ref, watch } from 'vue'
import { loupeBarControls } from '../logic/loupe-bar.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { useWaitingPress } from '../shared/waiting-press.ts'

const READ_ONLY: Writability = 'readOnly'

/** What the loupe's controls read from it and hand to it. */
export interface LoupeControlsContext {
	readonly props: Readonly<Pick<PhotoLoupeProps, 'pictures' | 'preset' | 'undoable' | 'results' | 'settings' | 'writabilityOf'>>
	/** The shown picture; not read on an empty view. */
	readonly picture: Readonly<Ref<Picture<SourceEntry>>>
	readonly flag: () => Flag | undefined
	/** Whether the end card shows over the last photo. */
	readonly ended: () => boolean
	readonly chromeFree: () => boolean
	/** Rejects the shown photo, or unflags a rejected one. */
	readonly rejectShown: () => void
	/** Told whether the loupe has the reject-first layout, bar or edges. */
	readonly barShownChanged: (shown: boolean) => void
}

/** Which of the loupe's flag controls show and act (LOUPE-002.21–.31). */
export function useLoupeControls({ props, picture, flag, ended, chromeFree, rejectShown, barShownChanged }: LoupeControlsContext) {
	/** Whether the loupe is in landscape on touch, where the controls sit at the edges (LOUPE-002.22). */
	const touchLandscape = useMediaQuery('(orientation: landscape) and (pointer: coarse)')
	/** Whether a preview tier of the shown photo painted (LOUPE-002.28). */
	const painted = ref(false)
	/** Whether the loupe is in the Cull view, whatever the flag buttons' layout (LOUPE-001.40). */
	const inCull = computed(() => props.preset!.autoAdvance && props.undoable !== null && props.results === null)
	/** The bar's controls; the Cull view is the one that advances (LOUPE-002.21–.31). */
	const controls = computed((): LoupeBarControls => {
		const empty = props.pictures.length === 0
		return loupeBarControls({
			layout: props.settings.flagButtons,
			cull: inCull.value,
			touchLandscape: touchLandscape.value,
			mirrored: props.settings.mirrorControls,
			flag: flag(),
			canUndo: props.undoable === true,
			ended: ended(),
			empty,
			readOnly: !empty && props.writabilityOf!(picture.value) === READ_ONLY,
			painted: painted.value,
		})
	})
	watch(() => controls.value.rejectFirst, barShownChanged, { immediate: true })
	/** Whether the bar or the edges may show: not hidden by *Flag buttons* or the chrome-free mode. */
	const allowed = () => props.settings.flagButtonsShown && !chromeFree()
	const barShown = computed(() => controls.value.bar && allowed())
	const edgesShown = computed(() => controls.value.edges && allowed())
	/** Whether the large flag buttons of today's layout show. */
	const flagButtonsShown = computed(() => props.settings.flagButtonsShown && !controls.value.rejectFirst)
	const rejectWhenPainted = useWaitingPress(picture, painted, () => controls.value.rejectActs && rejectShown())
	/** A press of *Reject* before the photo painted waits for the paint (LOUPE-002.23, .28). */
	function reject() {
		if (controls.value.reject) {
			rejectWhenPainted.press()
		}
	}

	return { painted, inCull, controls, barShown, edgesShown, flagButtonsShown, reject }
}
