// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'

import { computed, ref, watch } from 'vue'
import { etaSeconds } from '../logic/run-eta.ts'
import { t } from '../shared/l10n.ts'

const SECONDS_PER_MINUTE = 60
const MINUTES_PER_HOUR = 60
const MS_PER_SECOND = 1000

/** The estimate in words: under a minute, minutes, or hours with minutes. */
export function etaText(seconds: number): string {
	const minutes = Math.round(seconds / SECONDS_PER_MINUTE)
	if (seconds < SECONDS_PER_MINUTE) {
		return t('honeycomb', 'Less than a minute left')
	}
	if (minutes < MINUTES_PER_HOUR) {
		return t('honeycomb', 'About {minutes} min left', { minutes })
	}
	return t('honeycomb', 'About {hours} h {minutes} min left', { hours: Math.floor(minutes / MINUTES_PER_HOUR), minutes: minutes % MINUTES_PER_HOUR })
}

/** The seconds a pass still takes, counting only the time it was active; it starts afresh when the photos done fall back (SERIES-004.23). */
export function useRunEta(source: { now: () => number, done: Ref<number>, total: Ref<number>, final: Ref<boolean>, active: Ref<boolean> }) {
	const activeMs = ref(0)
	let since = source.now()
	let previous = source.done.value

	watch([source.done, source.active], ([done], [, wasActive]) => {
		const time = source.now()
		if (done < previous) {
			activeMs.value = 0
		} else if (wasActive) {
			activeMs.value += time - since
		}
		since = time
		previous = done
	})

	return computed(() => etaSeconds({ done: source.done.value, total: source.total.value, activeSeconds: activeMs.value / MS_PER_SECOND, final: source.final.value }))
}
