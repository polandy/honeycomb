<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { fireAndLog } from '../shared/fire-and-log.ts'

const props = defineProps<{
	/** The gerund label while busy, e.g. "Clearing the cache…". */
	busyLabel: string
	/** The work of a press; the button is busy until it answered or failed. */
	action?: () => Promise<unknown>
	/** A busy state the parent owns. */
	busy?: boolean
}>()

const emit = defineEmits<{
	/** A press while idle, when the button has no action of its own. */
	click: []
}>()

const running = ref(false)
// Busy keeps the button focusable: aria-disabled, never disabled.
const busyNow = computed(() => running.value || props.busy)

/** Turns busy before the action's first await, so a second press in the same task finds it busy (APP-005.2). */
function press(): void {
	if (busyNow.value) {
		return
	}
	if (props.action === undefined) {
		emit('click')
		return
	}
	running.value = true
	fireAndLog(props.action().finally(() => {
		running.value = false
	}), 'The action of a busy button failed')
}
</script>

<template>
	<NcButton :aria-busy="busyNow || undefined" :aria-disabled="busyNow || undefined" @click="press">
		<template v-if="busyNow" #icon>
			<NcLoadingIcon :size="20" />
		</template>
		{{ busyNow ? props.busyLabel : '' }}<slot v-if="!busyNow" />
	</NcButton>
</template>
