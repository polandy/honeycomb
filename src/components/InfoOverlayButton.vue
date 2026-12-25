<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import EditGlyph from '../edit/EditGlyph.vue'
import { useEditContext } from '../edit/edit-context.ts'
import { infoOverlayText } from '../loupe/info-overlay-text.ts'
import { INFO_OFF } from '../loupe/use-info-overlay.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { tip } from '../shared/tooltip-flow.ts'

const overlay = useEditContext()?.infoOverlay
const isOn = computed(() => overlay !== undefined && overlay.state.value !== INFO_OFF)
</script>

<template>
	<!-- Without `update:pressed` the state alone says whether it is pressed: two of three steps keep it so. -->
	<NcButton
		v-if="overlay !== undefined"
		variant="tertiary"
		:aria-label="infoOverlayText()"
		v-bind="tip(infoOverlayText(), keyCap('info-overlay'))"
		:pressed="isOn"
		@click="overlay.step()">
		<template #icon>
			<EditGlyph name="photoInfo" />
		</template>
	</NcButton>
</template>
