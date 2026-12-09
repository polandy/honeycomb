<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** Secondary beside the active picture's primary one. */
	secondary?: boolean
}>()

const emit = defineEmits<{ pick: [] }>()
</script>

<template>
	<NcButton
		class="pick-rest-button"
		:variant="props.secondary ? 'secondary' : 'primary'"
		wide
		v-bind="tip(t('honeycomb', 'Pick this, reject the rest'), keyCap('pick-rest'), true)"
		@click="emit('pick')">
		<template #icon>
			<AppIcon name="flagPick" />
		</template>
		{{ t('honeycomb', 'Pick this, reject the rest') }}
	</NcButton>
</template>
