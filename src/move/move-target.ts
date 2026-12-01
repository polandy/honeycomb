// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { ConflictChoice, ExistingFile, MoveCandidate } from '../logic/move-plan.ts'
import type { Picture } from '../logic/pairing.ts'
import type { MoveFlowContext } from './move-flow-context.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { existingFiles, leavesStorage, probeFolders, sourceFolders } from '../logic/move-plan.ts'
import { logger } from '../shared/logger.ts'

/** A picture of the move with its candidate. */
export interface NameablePicture {
	readonly picture: Picture<ListingEntry>
	readonly candidate: MoveCandidate
}

/** The move's target folder, what its folders hold and the conflict choices; probes again when the folders change (MOVE-004.28). */
export function useMoveTarget(probe: MoveFlowContext['probe'], nameable: () => readonly NameablePicture[], fail: (error: unknown) => void) {
	const target = ref<string | null>(null)
	const existing = shallowRef<ExistingFile[] | null>(null)
	const leaving = shallowRef<ReadonlySet<Picture<ListingEntry>>>(new Set())
	const choices = shallowRef<ReadonlyMap<Picture<ListingEntry>, ConflictChoice>>(new Map())
	const asked = ref<string | null>(null)
	const waiting = ref(false)
	let probes = 0

	const key = computed(() => {
		const moved = nameable().map((each) => each.candidate)
		return target.value === null || moved.length === 0 ? null : JSON.stringify([target.value, probeFolders(target.value, moved)])
	})

	/** Probes the folders the move writes into, unless they were asked for already. */
	function sync() {
		if (key.value === null || key.value === asked.value) {
			return
		}
		const id = ++probes
		const path = target.value!
		const all = nameable()
		const moved = all.map((each) => each.candidate)
		asked.value = key.value
		waiting.value = true
		probe(probeFolders(path, moved), sourceFolders(moved)).then((answer) => {
			if (id === probes) {
				const leaves = leavesStorage(path, moved, answer)
				leaving.value = new Set(all.filter((_, index) => leaves[index]).map((each) => each.picture))
				existing.value = existingFiles(answer.folders)
				waiting.value = false
			}
		}, (error: unknown) => {
			logger.error('Could not probe the move target folders', { error })
			fail(error)
		})
	}

	watch(key, sync)

	return {
		target,
		existing,
		leaving,
		choices,
		probing: computed(() => waiting.value || (key.value !== null && key.value !== asked.value)),
		/** Makes the folder the target, its choices cleared, and probes it. */
		choose: (path: string) => {
			probes++
			existing.value = null
			leaving.value = new Set()
			choices.value = new Map()
			asked.value = null
			waiting.value = false
			target.value = path
			sync()
		},
		/** Forgets the target and drops a probe in flight. */
		reset: () => {
			probes++
			target.value = null
			existing.value = null
			leaving.value = new Set()
			choices.value = new Map()
			asked.value = null
			waiting.value = false
		},
	}
}
