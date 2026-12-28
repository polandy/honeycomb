<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { IconName } from './AppIcon.vue'

import { computed, useId } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { blockedTip } from '../shared/tooltip-flow.ts'

/** One entry of a folder's ⋯ menu; a disabled one keeps its focus and shows its reason below it (FOLDERS-007.12). */
const props = withDefaults(defineProps<{
	label: string
	icon: IconName
	/** Why the entry is disabled, null while it is enabled. */
	disabledReason?: string | null
	/** A link the entry opens, null for an action. */
	href?: string | null
	/** Red text, for a delete. */
	danger?: boolean
	badge?: string | null
	/** A blank placeholder of the entry's size, while its label is still unknown. */
	pending?: boolean
}>(), { disabledReason: null, href: null, danger: false, badge: null, pending: false })

const emit = defineEmits<{
	select: []
}>()

const reasonId = useId()
const disabled = computed(() => props.disabledReason !== null)
</script>

<template>
	<div v-if="props.pending" class="folder-menu-item folder-menu-item--pending" aria-hidden="true" />
	<div v-else class="folder-menu-item">
		<NcButton
			variant="tertiary"
			alignment="start"
			wide
			v-bind="{ ...(props.href === null ? {} : { href: props.href }), ...blockedTip(props.label, props.disabledReason) }"
			:class="{ 'folder-menu__danger': props.danger, 'folder-menu-item--disabled': disabled }"
			:aria-describedby="disabled ? reasonId : undefined"
			@click="disabled || emit('select')">
			<template #icon>
				<AppIcon :name="props.icon" />
			</template>
			{{ props.label }}
		</NcButton>
		<span v-if="props.badge !== null" class="folder-menu__badge">{{ props.badge }}</span>
		<p v-if="disabled" :id="reasonId" class="folder-menu__reason">
			{{ props.disabledReason }}
		</p>
	</div>
</template>

<style scoped>
.folder-menu-item {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0 var(--default-grid-baseline);
	min-width: 0;
}

.folder-menu-item > :first-child {
	flex: 1 1 0;
	min-width: 0;
}

.folder-menu-item--pending {
	min-height: var(--default-clickable-area);
}

.folder-menu__danger :deep(.button-vue__text),
.folder-menu__danger :deep(.button-vue__icon) {
	color: var(--color-error-text);
}

.folder-menu-item--disabled {
	cursor: not-allowed;
}

.folder-menu-item--disabled :deep(.button-vue__text),
.folder-menu-item--disabled :deep(.button-vue__icon) {
	color: var(--color-text-maxcontrast);
}

.folder-menu__badge {
	padding: 0 calc(2 * var(--default-grid-baseline));
	border-radius: var(--border-radius-pill);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
	font-size: 13px;
	white-space: nowrap;
}

.folder-menu__reason {
	flex-basis: 100%;
	margin: 0 0 var(--default-grid-baseline) calc(11 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
	font-size: 13px;
}
</style>
