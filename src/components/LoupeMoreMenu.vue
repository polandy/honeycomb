<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionCheckbox from '@nextcloud/vue/components/NcActionCheckbox'
import NcActions from '@nextcloud/vue/components/NcActions'
import ActionIcon from './ActionIcon.vue'
import AppIcon from './AppIcon.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** Whether the source offers *Move* (IMMICH-002.17). */
	movable: boolean
	filmstripOpen: boolean
	/** Whether the large flag buttons show. */
	flagButtonsShown: boolean
}>()

const emit = defineEmits<{
	move: []
	'update:filmstripOpen': [open: boolean]
	'update:flagButtonsShown': [shown: boolean]
}>()
</script>

<template>
	<NcActions forceMenu :ariaLabel="t('honeycomb', 'More')" v-bind="tip(t('honeycomb', 'More'))">
		<template #icon>
			<AppIcon name="more" />
		</template>
		<NcActionButton v-if="props.movable" closeAfterClick @click="emit('move')">
			<template #icon>
				<ActionIcon name="move" />
			</template>
			{{ t('honeycomb', 'Move this photo') }}
		</NcActionButton>
		<NcActionCheckbox :modelValue="props.filmstripOpen" @update:modelValue="emit('update:filmstripOpen', $event)">
			{{ t('honeycomb', 'Filmstrip') }}
		</NcActionCheckbox>
		<NcActionCheckbox :modelValue="props.flagButtonsShown" @update:modelValue="emit('update:flagButtonsShown', $event)">
			{{ t('honeycomb', 'Show flag buttons') }}
		</NcActionCheckbox>
	</NcActions>
</template>
