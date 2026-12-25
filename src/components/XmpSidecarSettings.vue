<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Settings } from '../logic/settings.ts'

import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

defineProps<{
	settings: Settings
}>()

const emit = defineEmits<{
	/** A change of the settings; the app applies and saves it at once. */
	update: [patch: Partial<Settings>]
}>()
</script>

<template>
	<NcCheckboxRadioSwitch
		type="switch"
		:modelValue="settings.writeFlagsToXmp"
		:description="t('honeycomb', 'digiKam sees them at once, and a pick or reject changed in digiKam is taken over on the next visit. Stars, colour labels and tags are written either way.')"
		v-bind="tip(t('honeycomb', 'Write picks, rejects and Keep RAW to XMP sidecars'))"
		@update:modelValue="emit('update', { writeFlagsToXmp: $event })">
		{{ t('honeycomb', 'Write picks, rejects and Keep RAW to XMP sidecars') }}
	</NcCheckboxRadioSwitch>
</template>
