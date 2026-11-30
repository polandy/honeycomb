// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { WrittenState } from '../logic/immich-write-plan.ts'

import { shallowRef } from 'vue'

/** What the writes since the connection opened wrote, newer than the loaded entries' (IMMICH-004.32). */
export function useWrittenSince() {
	const writtenSince = shallowRef<ReadonlyMap<string, WrittenState>>(new Map())

	/** Takes in what a write wrote, so its assets are no longer pending. */
	function wrote(states: ReadonlyMap<string, WrittenState>) {
		writtenSince.value = new Map([...writtenSince.value, ...states])
	}

	/** Forgets every write, as a new connection opens. */
	function forget() {
		writtenSince.value = new Map()
	}

	return { writtenSince, wrote, forget }
}
