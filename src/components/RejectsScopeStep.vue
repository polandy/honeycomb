<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RejectScope } from '../logic/library-rejects.ts'
import type { LibraryRejectsFlow } from '../trash/library-rejects-flow.ts'

import { computed } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { readOnlyText, sharedWarningText, stayText } from '../trash/rejects-text.ts'

const props = defineProps<{
	flow: LibraryRejectsFlow
}>()

/** The scopes the flow was opened with: the row's folder, the shown level and the whole library. */
const scopes = computed(() => {
	const { folder, level } = props.flow.opened.value ?? { folder: null, level: null }
	const offered: { scope: RejectScope, label: string }[] = []
	if (folder !== null) {
		offered.push({ scope: 'folder', label: t('honeycomb', 'Only {name}', { name: folder.name }) })
	}
	if (level !== null) {
		offered.push({ scope: 'level', label: t('honeycomb', '{name} and subfolders', { name: level.name }) })
	}
	offered.push({ scope: 'library', label: t('honeycomb', 'Whole library') })
	return offered
})

/** "12 rejected photos", a scope's count with the switches as set. */
function countText(scope: RejectScope): string {
	const photos = props.flow.scopePhotos(scope)
	return n('honeycomb', '{count} rejected photo', '{count} rejected photos', photos, { count: formatNumber(photos) })
}
</script>

<template>
	<div class="rejects-scope">
		<h3>{{ t('honeycomb', 'Which rejected photos?') }}</h3>
		<fieldset class="rejects-scope__choices" :aria-label="t('honeycomb', 'Scope')">
			<NcCheckboxRadioSwitch
				v-for="item in scopes"
				:key="item.scope"
				type="radio"
				name="rejects-scope"
				:value="item.scope"
				:modelValue="props.flow.scope.value"
				:description="countText(item.scope)"
				v-bind="tip(item.label)"
				@update:modelValue="props.flow.chooseScope(item.scope)">
				{{ item.label }}
			</NcCheckboxRadioSwitch>
		</fieldset>
		<NcCheckboxRadioSwitch
			type="switch"
			:modelValue="props.flow.includeShared.value"
			:description="props.flow.sharedFolders.value.length > 0 ? sharedWarningText(props.flow.sharedFolders.value) : undefined"
			v-bind="tip(t('honeycomb', 'Include folders shared by you'))"
			@update:modelValue="props.flow.setIncludeShared">
			{{ t('honeycomb', 'Include folders shared by you') }}
		</NcCheckboxRadioSwitch>
		<NcCheckboxRadioSwitch
			type="switch"
			:modelValue="props.flow.onlyDone.value"
			:description="stayText(props.flow.notDonePhotos.value)"
			v-bind="tip(t('honeycomb', 'Only folders marked done'))"
			@update:modelValue="props.flow.setOnlyDone">
			{{ t('honeycomb', 'Only folders marked done') }}
		</NcCheckboxRadioSwitch>
		<ul class="rejects-scope__notes">
			<li v-if="props.flow.readOnlyFolders.value.length > 0">
				{{ readOnlyText(props.flow.readOnlyFolders.value) }}
			</li>
			<li v-if="props.flow.truncated.value">
				{{ t('honeycomb', 'Only the first rejected photos are listed; delete again for the rest.') }}
			</li>
			<li>{{ t('honeycomb', 'Rejects saved only in XMP sidecars are not included.') }}</li>
		</ul>
	</div>
</template>

<style scoped>
.rejects-scope__choices {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	margin-bottom: calc(2 * var(--default-grid-baseline));
	border: 0;
	padding: 0;
}

.rejects-scope__notes {
	margin-top: calc(2 * var(--default-grid-baseline));
	padding-inline-start: calc(4 * var(--default-grid-baseline));
	list-style: disc;
	color: var(--color-text-maxcontrast);
}
</style>
