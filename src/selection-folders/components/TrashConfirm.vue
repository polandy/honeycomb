<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { TrashPlan } from '../trash-plan.ts'

import { computed } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import { trashLineTexts } from '../selection-folders-step-text.ts'
import { trashConfirmButton, trashConfirmTitle, trashRecheckText } from '../selection-folders-text.ts'

const props = defineProps<{
	plan: TrashPlan
}>()

const emit = defineEmits<{
	cancel: []
	confirm: []
}>()

const lines = computed(() => trashLineTexts(props.plan.lines))
</script>

<template>
	<ConfirmDialog
		:title="trashConfirmTitle(props.plan.pairs.length)"
		:confirmLabel="trashConfirmButton(props.plan.pairs.length)"
		cancel
		danger
		focusCancel
		@cancel="emit('cancel')"
		@confirm="emit('confirm')">
		<ul data-trash-lines>
			<li v-for="line in lines.moves" :key="line">
				{{ line }}
			</li>
		</ul>
		<p>{{ lines.stays }}</p>
		<p>{{ trashRecheckText() }}</p>
	</ConfirmDialog>
</template>
