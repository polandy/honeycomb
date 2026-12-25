<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const emit = defineEmits<{ reject: [] }>()
</script>

<template>
	<NcButton
		class="reject-rest-button"
		variant="secondary"
		wide
		v-bind="tip(t('honeycomb', 'Reject the rest'), undefined, true)"
		@click="emit('reject')">
		<template #icon>
			<AppIcon name="flagX" />
		</template>
		{{ t('honeycomb', 'Reject the rest') }}
	</NcButton>
</template>
