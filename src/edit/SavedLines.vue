<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ModalPanel from '../components/ModalPanel.vue'
import EditChips from './EditChips.vue'
import { mergeEdit } from '../logic/xmp/edit-merge.ts'
import { editProperties } from '../logic/xmp/edit-props.ts'
import { EMPTY_PACKET } from '../logic/xmp/model.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { whatIsSavedText } from './edit-text.ts'

const props = defineProps<{
	picture: Picture<SourceEntry>
	/** The edit as a save would write it now; null for none. */
	edit: EditWrite | null
	/** The orientation a save would write, null for none. */
	orientation: number | null
	/** Where the dialog opens. */
	container: string
}>()

const emit = defineEmits<{ close: [] }>()

const lines = computed(() => [
	...(props.edit === null ? [] : [...editProperties(mergeEdit(EMPTY_PACKET, props.edit))]),
	...(props.orientation === null ? [] : [['tiff:Orientation', props.orientation] as const]),
].map(([name, value]) => `${name}="${value}"`))
</script>

<template>
	<ModalPanel :title="whatIsSavedText()" :container="props.container" @close="emit('close')">
		<p v-if="lines.length === 0">
			{{ t('honeycomb', 'Nothing: this photo has no edit.') }}
		</p>
		<ul v-else class="saved-lines">
			<li v-for="line in lines" :key="line">
				{{ line }}
			</li>
		</ul>
		<EditChips :picture="props.picture" saved />
		<template #actions>
			<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Close'))" @click="emit('close')">
				{{ t('honeycomb', 'Close') }}
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
.saved-lines {
	margin: 0;
	padding: 0;
	font-family: var(--font-face-monospace, monospace);
	font-size: var(--font-size-small);
	list-style: none;
	overflow-wrap: anywhere;
}
</style>
