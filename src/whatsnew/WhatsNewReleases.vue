<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { NewsSection } from './news.ts'

import { ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from '../components/AppIcon.vue'
import DisclosurePanel from '../components/DisclosurePanel.vue'
import WhatsNewPoints from './WhatsNewPoints.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The releases with their points, newest first; the newest starts open. */
	releases: readonly NewsSection[]
}>()

const open = ref<ReadonlySet<string>>(new Set(props.releases.slice(0, 1).map(({ version }) => version)))

/** Opens or closes a release; the others stay as they are. */
function toggle(version: string) {
	const next = new Set(open.value)
	if (!next.delete(version)) {
		next.add(version)
	}
	open.value = next
}

const panelId = (version: string) => `whats-new-${version.replaceAll('.', '-')}`
const nameOf = (version: string) => t('honeycomb', 'What\'s new in {version}', { version })
</script>

<template>
	<h4 class="whats-new-releases__title">
		{{ t('honeycomb', 'What\'s new') }}
	</h4>
	<ul class="whats-new-releases">
		<li v-for="{ version, points } in props.releases" :key="version">
			<NcButton
				variant="tertiary"
				alignment="start"
				wide
				:aria-label="nameOf(version)"
				:aria-expanded="open.has(version)"
				:aria-controls="panelId(version)"
				v-bind="tip(nameOf(version))"
				@click="toggle(version)">
				<template #icon>
					<AppIcon name="chevronRight" class="whats-new-releases__chevron" :class="{ 'whats-new-releases__chevron--open': open.has(version) }" />
				</template>
				{{ version }}
			</NcButton>
			<DisclosurePanel :id="panelId(version)" :open="open.has(version)">
				<WhatsNewPoints class="whats-new-releases__points" :points="points" />
			</DisclosurePanel>
		</li>
	</ul>
</template>

<style scoped>
.whats-new-releases__title {
	margin-block: calc(6 * var(--default-grid-baseline)) calc(2 * var(--default-grid-baseline));
	font-size: calc(1.2 * var(--default-font-size));
	font-weight: bold;
}

.whats-new-releases {
	max-width: 640px;
	font-variant-numeric: tabular-nums;
}

.whats-new-releases > li {
	border-block-start: 1px solid var(--color-border);
}

.whats-new-releases > li:last-child {
	border-block-end: 1px solid var(--color-border);
}

.whats-new-releases__points {
	margin-block-end: calc(3 * var(--default-grid-baseline));
}

.whats-new-releases__chevron {
	transition: transform 150ms;
}

.whats-new-releases__chevron--open {
	transform: rotate(90deg);
}

@media (prefers-reduced-motion: reduce) {
	.whats-new-releases__chevron {
		transition: none;
	}
}
</style>
