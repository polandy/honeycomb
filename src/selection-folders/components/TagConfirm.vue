<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { TagPlan } from '../tag-plan.ts'

import ConfirmDialog from '../../components/ConfirmDialog.vue'
import { noFileMovesText, tagConfirmButton, tagConfirmTitle, tagIntoText, tagLineTexts } from '../selection-folders-text.ts'

const props = defineProps<{
	plan: TagPlan
}>()

const emit = defineEmits<{
	cancel: []
	confirm: []
}>()
</script>

<template>
	<ConfirmDialog
		:title="tagConfirmTitle(props.plan.targets.length)"
		:confirmLabel="tagConfirmButton(props.plan.targets.length)"
		cancel
		@cancel="emit('cancel')"
		@confirm="emit('confirm')">
		<p>{{ tagIntoText() }}</p>
		<ul data-tag-lines>
			<li v-for="line in tagLineTexts(props.plan.lines)" :key="line">
				{{ line }}
			</li>
		</ul>
		<p>{{ noFileMovesText() }}</p>
	</ConfirmDialog>
</template>
