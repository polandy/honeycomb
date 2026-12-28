<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ExportOptions } from './use-export.ts'

import { computed } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ExportChoice from './ExportChoice.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { qualityLabel, qualityTip, sizeLabel, sizeTip } from './export-text.ts'
import { QUALITIES } from './use-export.ts'

const props = defineProps<{
	/** What is chosen. */
	options: Omit<ExportOptions, 'name'>
	/** The sizes offered. */
	sizes: readonly ExportOptions['size'][]
}>()

const emit = defineEmits<{ change: [change: Partial<Omit<ExportOptions, 'name'>>] }>()

const sizeChoices = computed(() => props.sizes.map((id) => ({ id, label: sizeLabel(id), tip: sizeTip(id) })))
const qualities = QUALITIES.map((id) => ({ id, label: qualityLabel(id), tip: qualityTip(id) }))
</script>

<template>
	<span class="export-options__label" aria-hidden="true">{{ t('honeycomb', 'Size') }}</span>
	<ExportChoice
		class="export-options__sizes"
		:label="t('honeycomb', 'Size')"
		:choices="sizeChoices"
		:chosen="props.options.size"
		@update:chosen="emit('change', { size: $event })" />
	<span class="export-options__label" aria-hidden="true">{{ t('honeycomb', 'Quality') }}</span>
	<ExportChoice
		:label="t('honeycomb', 'Quality')"
		:choices="qualities"
		:chosen="props.options.quality"
		@update:chosen="emit('change', { quality: $event })" />
	<NcCheckboxRadioSwitch
		class="export-options__whole"
		:modelValue="props.options.removeLocation"
		v-bind="tip(t('honeycomb', 'Leave the place out of the copy'))"
		@update:modelValue="emit('change', { removeLocation: $event === true })">
		{{ t('honeycomb', 'Remove the location from the copy') }}
	</NcCheckboxRadioSwitch>
</template>

<style scoped src="./export-options.css" />
