<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import { t } from '../shared/l10n.ts'

withDefaults(defineProps<{
	text: string
	/** Whether to offer *Choose a folder…* beside *Try again*. */
	canChooseFolder?: boolean
}>(), { canChooseFolder: true })

const emit = defineEmits<{
	retry: []
	chooseFolder: []
}>()
</script>

<template>
	<NcEmptyContent :name="text">
		<template #action>
			<NcButton variant="primary" @click="emit('retry')">
				{{ t('honeycomb', 'Try again') }}
			</NcButton>
			<NcButton v-if="canChooseFolder" @click="emit('chooseFolder')">
				{{ t('honeycomb', 'Choose a folder…') }}
			</NcButton>
		</template>
	</NcEmptyContent>
</template>
