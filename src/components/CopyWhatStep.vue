<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CopyFlow } from '../copy/copy-flow.ts'
import type { CopyWhat } from '../logic/copy-plan.ts'

import { computed } from 'vue'
import { COPY_CONFLICT, COPY_WHAT, planCopy } from '../logic/copy-plan.ts'
import { formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{ flow: CopyFlow }>()
const flow = props.flow

const CHOICES: readonly { what: CopyWhat, label: () => string }[] = [
	{ what: COPY_WHAT.WHOLE, label: () => t('honeycomb', 'Whole photos') },
	{ what: COPY_WHAT.RAW, label: () => t('honeycomb', 'RAW only') },
	{ what: COPY_WHAT.JPEG, label: () => t('honeycomb', 'JPEG only') },
]

/** What each choice would copy, for its line. */
const sizes = computed(() => new Map(CHOICES.map(({ what }) => {
	const plan = planCopy(flow.pictures.value ?? [], what)
	return [what, t('honeycomb', '{files} · {size}', { files: n('honeycomb', '{count} file', '{count} files', plan.files, { count: formatNumber(plan.files) }, PLAIN_TEXT), size: formatFileSize(plan.bytes) })]
})))
/** What a choice would copy, for its line. */
const sizeOf = (what: CopyWhat) => sizes.value.get(what) ?? ''
const nothing = computed(() => flow.plan.value.nothing.length)
/** The target with what goes there, and the room it has left when it says so. */
const summary = computed(() => {
	const free = flow.probe.value?.freeBytes ?? null
	const text = t('honeycomb', 'To {folder}: {summary}', { folder: flow.target.value ?? '', summary: sizeOf(flow.what.value) })
	return free === null ? text : t('honeycomb', '{text} · {free} free', { text, free: formatFileSize(free) })
})
const conflicted = computed(() => flow.conflicts.value.photos.length)
</script>

<template>
	<div class="copy-what">
		<h3>{{ t('honeycomb', 'What to copy') }}</h3>
		<div class="copy-what__choices" role="radiogroup" :aria-label="t('honeycomb', 'What to copy')">
			<button
				v-for="choice in CHOICES"
				:key="choice.what"
				type="button"
				role="radio"
				class="copy-what__choice"
				:aria-checked="flow.what.value === choice.what"
				v-bind="tip(choice.label())"
				@click="flow.what.value = choice.what">
				<strong>{{ choice.label() }}</strong>
				<small>{{ sizeOf(choice.what) }}</small>
			</button>
		</div>
		<p v-if="nothing > 0" class="move-dialog__hint">
			{{ n('honeycomb', '{count} photo has no file of this choice and is not copied.', '{count} photos have no file of this choice and are not copied.', nothing, { count: formatNumber(nothing) }, PLAIN_TEXT) }}
		</p>
		<p v-if="flow.notPermitted.value > 0" class="move-dialog__hint">
			{{ n('honeycomb', '{count} photo is in a share without download and is not copied.', '{count} photos are in a share without download and are not copied.', flow.notPermitted.value, { count: formatNumber(flow.notPermitted.value) }, PLAIN_TEXT) }}
		</p>
		<p v-if="flow.plan.value.sent.length === 0" class="move-dialog__missing" role="alert">
			{{ t('honeycomb', 'No photo has a file of this choice. Choose another one.') }}
		</p>
		<p v-else-if="flow.noRoom.value" class="move-dialog__missing" role="alert">
			{{ t('honeycomb', 'The target folder has no room for these files.') }}
		</p>
		<p v-else-if="flow.probe.value !== null && flow.plan.value.sent.length > flow.notPermitted.value" class="copy-what__summary">
			{{ summary }}
		</p>
		<section v-if="conflicted > 0" class="copy-what__conflicts">
			<h3>{{ t('honeycomb', 'Names already in the folder') }}</h3>
			<p>
				{{ n('honeycomb', '{count} photo has a file name that the folder holds already.', '{count} photos have a file name that the folder holds already.', conflicted, { count: formatNumber(conflicted) }, PLAIN_TEXT) }}
			</p>
			<slot />
			<ul v-if="flow.conflict.value === COPY_CONFLICT.SUFFIX && flow.conflicts.value.example !== null" class="copy-what__names" :aria-label="t('honeycomb', 'New names of the first photo')">
				<li v-for="name in flow.conflicts.value.example" :key="name.from">
					{{ t('honeycomb', '{from} → {to}', { from: name.from, to: name.to }) }}
				</li>
			</ul>
			<p v-else-if="flow.conflict.value === COPY_CONFLICT.SKIP" class="move-dialog__hint">
				{{ t('honeycomb', 'These photos are not copied; the folder keeps its files.') }}
			</p>
			<template v-else-if="flow.conflict.value === COPY_CONFLICT.REPLACE">
				<p class="move-dialog__hint">
					{{ t('honeycomb', 'The files in the folder go to the Nextcloud trash bin and the copies take their place.') }}
				</p>
				<label class="copy-what__permanent">
					<input v-model="flow.permanent.value" type="checkbox" v-bind="tip(t('honeycomb', 'Delete a file for good where the trash bin cannot keep it'))">
					{{ t('honeycomb', 'Delete a file for good where the trash bin cannot keep it') }}
				</label>
			</template>
		</section>
	</div>
</template>

<style scoped src="./move-dialogs.css" />

<style scoped>
.copy-what h3 {
	margin: 0 0 calc(var(--default-grid-baseline) * 2);
	font-size: 1em;
}

.copy-what__choices {
	display: grid;
	gap: calc(var(--default-grid-baseline) * 2);
}

.copy-what__choice {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	min-height: 44px;
	padding: calc(var(--default-grid-baseline) * 2) calc(var(--default-grid-baseline) * 3);
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-element, var(--border-radius-large));
	background: var(--color-main-background);
	color: var(--color-main-text);
	text-align: start;
}

.copy-what__choice[aria-checked="true"] {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element-light);
}

.copy-what__conflicts,
.copy-what__summary {
	margin-top: calc(var(--default-grid-baseline) * 4);
}

.copy-what__names {
	margin: calc(var(--default-grid-baseline) * 2) 0 0;
	padding-inline-start: calc(var(--default-grid-baseline) * 4);
}

.copy-what__permanent {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	min-height: 44px;
}
</style>
