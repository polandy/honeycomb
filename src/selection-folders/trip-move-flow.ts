// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { FolderPreview } from './preview-model.ts'
import type { TagRun } from './selection-folders-api.ts'
import type { FolderNames } from './taken-names.ts'
import type { MovePhoto } from './trip-move-plan.ts'

import { computed, ref } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { namesText } from './selection-folders-move-text.ts'
import { scannedNames, takenCount, useTakenNames } from './taken-names.ts'
import { movePlan } from './trip-move-plan.ts'

/** What the confirm of step 3 needs of the page. */
interface TripMoveDeps {
	readonly folders: Readonly<Ref<readonly FolderPreview[]>>
	readonly run: Readonly<Ref<TagRun | null>>
	/** The folders step 2 ended for. */
	readonly resolved: Readonly<Ref<ReadonlySet<number>>>
	readonly listNames: (folder: string) => Promise<FolderNames>
	readonly move: (photos: readonly MovePhoto[]) => Promise<void>
}

/** The confirm of step 3: its ticks, its target folders and the names taken there (SELFOLDERS-006 *Confirm*). */
export function useTripMove(deps: TripMoveDeps) {
	const confirming = ref(false)
	/** The target folders the user chose, by selection folder. */
	const targets = ref<ReadonlyMap<number, string>>(new Map())
	const unticked = ref<ReadonlySet<number>>(new Set())
	const plan = computed(() => movePlan(deps.folders.value, deps.run.value, deps.resolved.value, targets.value, unticked.value))
	const taken = useTakenNames(deps.listNames, (error) => logger.error('Could not list a target folder of the selection-folder move.', { error }))
	/** Empty while no line has a target, as there is no folder to check. */
	const names = computed(() => (plan.value.lines.every((line) => line.target === null) ? '' : namesText(taken.state.value, takenCount(plan.value.photos, new Set([...scannedNames(deps.folders.value), ...taken.listed.value])))))

	/** Reads the names in every target folder of the plan. */
	function readNames() {
		fireAndLog(taken.read(plan.value.lines.flatMap((line) => (line.target === null ? [] : [line.target]))), 'Could not check the names of the selection-folder move.')
	}

	/** Opens the confirm with every copy ticked. */
	function open() {
		unticked.value = new Set()
		confirming.value = true
		readNames()
	}

	/** Closes the confirm; nothing moves. */
	function cancel() {
		confirming.value = false
	}

	/** Moves what the confirm shows. */
	function confirm() {
		confirming.value = false
		fireAndLog(deps.move(plan.value.photos), 'The confirmed move of the selection folders failed.')
	}

	/** Takes the folder the user chose for a selection folder's photos. */
	function chooseTarget(folderId: number, path: string) {
		targets.value = new Map([...targets.value, [folderId, path]])
		readNames()
	}

	/** Ticks copies or takes their ticks out. */
	function tick(leadIds: readonly number[], on: boolean) {
		const next = new Set(unticked.value)
		leadIds.forEach((leadId) => (on ? next.delete(leadId) : next.add(leadId)))
		unticked.value = next
	}

	return { confirming, plan, names, open, cancel, confirm, chooseTarget, tick }
}
