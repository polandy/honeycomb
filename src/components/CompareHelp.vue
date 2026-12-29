<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ModalPanel from './ModalPanel.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** Where the compare is mounted, so the list opens over it. */
	container: string
	/** Leaves the deciding keys out. */
	viewOnly?: boolean
}>()

const emit = defineEmits<{ close: [] }>()

/** The keys of the two-photo compare and what they do here (SERIES-010.15). */
const KEYS: readonly { keys: string, does: string, decides?: true }[] = [
	{ keys: 'Space', does: t('honeycomb', 'Blink: show the other photo (not Next as in the loupe)') },
	{ keys: 'V', does: t('honeycomb', 'Next view: side by side, blink, wipe') },
	{ keys: 'Esc', does: t('honeycomb', 'Back to side by side, then close') },
	{ keys: 'Z', does: t('honeycomb', 'Zoom: Fit, 100 %, 200 %') },
	{ keys: '+ −', does: t('honeycomb', 'Zoom in or out') },
	{ keys: '← → ↑ ↓', does: t('honeycomb', 'Pan, with Shift further') },
	{ keys: 'L', does: t('honeycomb', 'Link or unlink zoom and pan') },
	{ keys: 'S', does: t('honeycomb', 'Swap A and B') },
	{ keys: 'Tab', does: t('honeycomb', 'Make the other photo active') },
	{ keys: 'P U X', does: t('honeycomb', 'Pick, unflag or reject the active photo'), decides: true },
	{ keys: 'W', does: t('honeycomb', 'Winner mode'), decides: true },
	{ keys: 'N', does: t('honeycomb', 'Next candidate'), decides: true },
	{ keys: 'Ctrl+Z', does: t('honeycomb', 'Undo'), decides: true },
	{ keys: 'I', does: t('honeycomb', 'Info') },
	{ keys: 'H', does: t('honeycomb', 'Histogram') },
	{ keys: 'C', does: t('honeycomb', 'Clipping') },
	{ keys: 'Shift F', does: t('honeycomb', 'Focus peaking') },
	{ keys: 'J', does: t('honeycomb', 'Jump to the next face') },
	{ keys: 'Shift J', does: t('honeycomb', 'Jump to the eyes') },
	{ keys: '?', does: t('honeycomb', 'This list') },
]

/** Escape and ? close the list and nothing else, wherever the focus is. */
function onKeydown(event: KeyboardEvent) {
	if (event.key === 'Escape' || event.key === '?') {
		event.preventDefault()
		event.stopPropagation()
		emit('close')
	}
}
// Captured on the window, since the dialog's own focus trap may hold the key.
onMounted(() => window.addEventListener('keydown', onKeydown, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<template>
	<ModalPanel
		class="compare-two__help"
		:title="t('honeycomb', 'Keyboard shortcuts')"
		size="normal"
		:container="props.container"
		@close="emit('close')">
		<dl class="compare-two__keys">
			<template v-for="each in KEYS.filter((entry) => !props.viewOnly || !entry.decides)" :key="each.keys">
				<dt><kbd>{{ each.keys }}</kbd></dt>
				<dd>{{ each.does }}</dd>
			</template>
		</dl>
		<template #actions>
			<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Close'))" @click="emit('close')">
				{{ t('honeycomb', 'Close') }}
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
.compare-two__keys {
	display: grid;
	grid-template-columns: max-content 1fr;
	gap: 4px 16px;
	margin: 0;
}

.compare-two__keys dd {
	margin: 0;
}
</style>
