<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CopyPatternId, ImmichCopyFlow } from '../immich/immich-copy-flow.ts'

import { computed } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import FolderTree from './FolderTree.vue'
import { COPY_PATTERNS } from '../immich/immich-copy-flow.ts'
import { templateProblemText } from '../move/name-template-text.ts'
import { n, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: ImmichCopyFlow
}>()

const flow = props.flow
const LABELS: Readonly<Record<CopyPatternId, string>> = {
	month: t('honeycomb', 'By month and event'),
	day: t('honeycomb', 'By day and job'),
	keep: t('honeycomb', 'Keep names'),
	custom: t('honeycomb', 'Custom'),
}
const problem = computed(() => (flow.parsed.value.ok ? '' : templateProblemText(flow.templateText.value, flow.parsed.value.problem, flow.parsed.value.column)))
</script>

<template>
	<div class="immich-copy-destination">
		<h3>{{ t('honeycomb', 'Copy into') }}</h3>
		<div class="immich-copy-destination__target">
			<code>{{ flow.target.value }}</code>
			<button
				type="button"
				class="immich-copy-destination__change"
				:aria-expanded="flow.pickerOpen.value"
				v-bind="tip(t('honeycomb', 'Change'))"
				@click="flow.pickerOpen.value = !flow.pickerOpen.value">
				{{ t('honeycomb', 'Change') }}
			</button>
		</div>
		<div v-if="flow.pickerOpen.value" class="immich-copy-destination__tree">
			<FolderTree
				:ticked="[flow.target.value]"
				:listFolders="flow.listFolders"
				single
				@toggle="flow.chooseTarget($event)" />
		</div>
		<h3><label for="immich-copy-event">{{ t('honeycomb', 'Event') }}</label></h3>
		<input
			id="immich-copy-event"
			v-model="flow.event.value"
			type="text"
			maxlength="40"
			:placeholder="t('honeycomb', 'e.g. Zoo')">
		<h3>{{ t('honeycomb', 'Pattern') }}</h3>
		<div class="immich-copy-destination__patterns" role="radiogroup" :aria-label="t('honeycomb', 'Pattern')">
			<button
				v-for="{ id } in COPY_PATTERNS"
				:key="id"
				type="button"
				role="radio"
				:aria-checked="flow.pattern.value === id"
				v-bind="tip(LABELS[id])"
				@click="flow.pattern.value = id">
				{{ LABELS[id] }}
			</button>
		</div>
		<code class="immich-copy-destination__template">{{ flow.templateText.value }}</code>
		<input
			v-if="flow.pattern.value === 'custom'"
			v-model="flow.custom.value"
			type="text"
			:aria-label="t('honeycomb', 'Custom pattern')"
			:aria-invalid="problem !== ''">
		<p v-if="problem !== ''" class="immich-copy-destination__problem" role="alert">
			{{ problem }}
		</p>
		<NcCheckboxRadioSwitch v-model="flow.keepEventTogether.value" type="switch" v-bind="tip(t('honeycomb', 'Keep the event in one folder'))">
			{{ t('honeycomb', 'Keep the event in one folder') }}
			<small>{{ t('honeycomb', 'Folders by the earliest photo, names by each photo’s own time') }}</small>
		</NcCheckboxRadioSwitch>
		<NcCheckboxRadioSwitch v-model="flow.motion.value" type="switch" v-bind="tip(t('honeycomb', 'Include the motion part of live photos'))">
			{{ t('honeycomb', 'Include the motion part of live photos') }}
		</NcCheckboxRadioSwitch>
		<NcCheckboxRadioSwitch v-model="flow.rejects.value" type="switch" v-bind="tip(n('honeycomb', 'Include rejected photos ({count})', 'Include rejected photos ({count})', flow.sources.value.rejected, { count: flow.sources.value.rejected }))">
			{{ n('honeycomb', 'Include rejected photos ({count})', 'Include rejected photos ({count})', flow.sources.value.rejected, { count: flow.sources.value.rejected }) }}
		</NcCheckboxRadioSwitch>
		<h3>{{ t('honeycomb', 'The photos will land in') }}</h3>
		<p v-if="flow.loading.value">
			{{ t('honeycomb', 'Reading the photos from Immich…') }}
		</p>
		<ul v-else class="immich-copy-destination__landing" :aria-label="t('honeycomb', 'Target folders')">
			<li v-for="{ folder, count } in flow.landing.value" :key="folder">
				<code>{{ flow.target.value }}/{{ folder }}/</code>
				<span>{{ n('honeycomb', '{count} photo', '{count} photos', count, { count }) }}</span>
			</li>
		</ul>
		<p v-if="flow.sources.value.pairs > 0" class="immich-copy-destination__note">
			{{ n('honeycomb', '{count} RAW+JPEG pair moves whole.', '{count} RAW+JPEG pairs move whole.', flow.sources.value.pairs, { count: flow.sources.value.pairs }) }}
		</p>
		<p v-if="!flow.rejects.value && flow.sources.value.rejected > 0" class="immich-copy-destination__note">
			{{ n('honeycomb', '{count} rejected photo is left out.', '{count} rejected photos are left out.', flow.sources.value.rejected, { count: flow.sources.value.rejected }) }}
		</p>
		<p v-if="flow.sources.value.missing > 0" class="immich-copy-destination__note">
			{{ n('honeycomb', '{count} photo is no longer in Immich and is left out.', '{count} photos are no longer in Immich and are left out.', flow.sources.value.missing, { count: flow.sources.value.missing }) }}
		</p>
	</div>
</template>

<style scoped>
.immich-copy-destination {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
}

.immich-copy-destination h3 {
	margin: calc(var(--default-grid-baseline) * 2) 0 0;
	font-size: 1em;
}

.immich-copy-destination__target,
.immich-copy-destination__landing li {
	display: flex;
	flex-wrap: wrap;
	gap: calc(var(--default-grid-baseline) * 2);
	align-items: center;
}

.immich-copy-destination__tree {
	max-height: 40vh;
	overflow-y: auto;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element, var(--border-radius-large));
}

.immich-copy-destination__patterns {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}

.immich-copy-destination__patterns [aria-checked='true'] {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.immich-copy-destination__template {
	overflow-wrap: anywhere;
	color: var(--color-text-maxcontrast);
}

.immich-copy-destination__landing {
	margin: 0;
	padding: 0;
	list-style: none;
}

.immich-copy-destination__problem {
	color: var(--color-text-error, var(--color-error));
}

.immich-copy-destination__note {
	color: var(--color-text-maxcontrast);
}
</style>
