<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { useExportMany } from './use-export-many.ts'

import { useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import EditGlyph from './EditGlyph.vue'
import ExportFolderRow from './ExportFolderRow.vue'
import ExportFrame from './ExportFrame.vue'
import ExportLook from './ExportLook.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { manyLeadText, manyNamesText } from './export-many-text.ts'
import { exportText } from './export-text.ts'
import { MANY_SIZES } from './use-export-many.ts'

const props = defineProps<{
	exporting: ReturnType<typeof useExportMany>
	/** Whether a finger points here. */
	touch?: () => boolean
}>()

const { options, folder, summary, set, run, close } = props.exporting
const startButton = useTemplateRef<InstanceType<typeof NcButton>>('startButton')

/** The button that starts the run, on which the focus starts as there is no name to type. */
function actionElement(): HTMLElement | null {
	const button: unknown = startButton.value?.$el
	return button instanceof HTMLElement ? button : null
}
</script>

<template>
	<ExportFrame
		:exporting="props.exporting"
		:firstFocus="actionElement"
		v-bind="props.touch === undefined ? {} : { touch: props.touch }"
		@close="close">
		<template #lead>
			{{ manyLeadText() }}
		</template>
		<template #default="{ choose }">
			<div class="export-options">
				<span class="export-options__label">{{ t('honeycomb', 'Folder') }}</span>
				<ExportFolderRow :folder="folder" @choose="choose" />
				<p class="export-options__whole export-options__names">
					{{ manyNamesText() }}
				</p>
				<ExportLook :options="options" :sizes="MANY_SIZES" @change="set" />
			</div>
		</template>
		<template #summary>
			<p class="export-dialog__line">
				{{ summary }}
			</p>
		</template>
		<template #leave>
			<NcButton
				key="cancel"
				class="export-dialog__cancel"
				variant="secondary"
				v-bind="tip(t('honeycomb', 'Close without exporting'))"
				@click="close">
				{{ t('honeycomb', 'Cancel') }}
			</NcButton>
		</template>
		<template #action>
			<NcButton
				ref="startButton"
				class="export-dialog__action"
				variant="primary"
				v-bind="tip(t('honeycomb', 'Export the copies'))"
				@click="run">
				<template #icon>
					<EditGlyph name="export" />
				</template>
				{{ exportText() }}
			</NcButton>
		</template>
	</ExportFrame>
</template>

<style scoped src="./export-dialog.css" />

<style scoped src="./export-options.css" />
