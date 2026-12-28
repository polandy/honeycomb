<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { shownPath } from './export-text.ts'

const props = defineProps<{
	/** The folder the copy goes into. */
	folder: string
}>()

const emit = defineEmits<{
	/** The person wants another folder. */
	choose: []
}>()
</script>

<template>
	<div class="export-folder">
		<!-- The isolated text keeps its slashes in order inside a line that is cut at its start. -->
		<span class="export-folder__path" v-bind="tip(shownPath(props.folder))"><bdi>{{ shownPath(props.folder) }}</bdi></span>
		<NcButton
			class="export-folder__choose"
			variant="secondary"
			v-bind="tip(t('honeycomb', 'Choose another folder'))"
			@click="emit('choose')">
			{{ t('honeycomb', 'Choose') }}
		</NcButton>
	</div>
</template>

<style scoped>
.export-folder {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	min-width: 0;
}

/* A long path loses its start, as its end names the folder. */
.export-folder__path {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	direction: rtl;
	text-align: left;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.export-folder__choose {
	flex: none;
}
</style>
