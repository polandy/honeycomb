<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { EndDoneOffer } from '../logic/grid-done.ts'

import { ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import BusyButton from './BusyButton.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The open folder's done state (FOLDERS-008). */
	offer: EndDoneOffer
	/** Whether the folder's *Mark done* write runs. */
	busy: boolean
	/** Whether a next folder follows, so *Mark done and open next* has somewhere to go. */
	next: boolean
	/** Whether *Mark done and open next* shows its key. */
	keys?: boolean
}>()

const emit = defineEmits<{
	markDone: []
	markDoneNext: []
	reopen: []
}>()

/** The button pressed last, which alone reads *Marking…* while the write runs. */
const pressed = ref<'markDone' | 'markDoneNext' | null>(null)

/** Asks for `action` and remembers which button asked. */
function press(action: 'markDone' | 'markDoneNext') {
	pressed.value = action
	if (action === 'markDone') {
		emit('markDone')
	} else {
		emit('markDoneNext')
	}
}
</script>

<template>
	<template v-if="props.offer.state === 'done'">
		<span class="folder-end-done__line">{{ props.offer.doneLine }}</span>
		<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Reopen'))" @click="emit('reopen')">
			{{ t('honeycomb', 'Reopen') }}
		</NcButton>
	</template>
	<template v-else>
		<BusyButton
			v-if="props.next"
			variant="primary"
			:busyLabel="t('honeycomb', 'Marking…')"
			:busy="props.busy && pressed === 'markDoneNext'"
			v-bind="tip(t('honeycomb', 'Mark done and open next ›'), props.keys ? keyCap('done-next-folder') : undefined)"
			@click="press('markDoneNext')">
			{{ t('honeycomb', 'Mark done and open next ›') }}
			<kbd v-if="props.keys">{{ keyCap('done-next-folder') }}</kbd>
		</BusyButton>
		<BusyButton
			:variant="props.next ? 'secondary' : 'primary'"
			:busyLabel="t('honeycomb', 'Marking…')"
			:busy="props.busy && pressed === 'markDone'"
			v-bind="tip(t('honeycomb', 'Mark done'))"
			@click="press('markDone')">
			{{ t('honeycomb', 'Mark done') }}
		</BusyButton>
	</template>
</template>

<style scoped>
.folder-end-done__line {
	color: var(--color-text-maxcontrast);
}
</style>
