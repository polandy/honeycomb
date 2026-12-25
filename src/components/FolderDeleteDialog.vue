<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderDeleteFlow } from '../folders/folder-delete-flow.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ConfirmDialog from './ConfirmDialog.vue'
import { confirmTitleText, countFailedText, endSharesText, tryAgainText } from '../folders/folder-delete-text.ts'
import { confirmButton, contentsLines } from '../folders/folder-delete.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

/** The confirm of *Delete folder…*: what is in the folder, the shares tick, *Cancel* focused (DELETE-007.2, .3). */
const props = defineProps<{ flow: FolderDeleteFlow }>()

const asking = computed(() => props.flow.asking.value)
const button = computed(() => confirmButton(asking.value?.counts ?? null, asking.value?.ticked ?? false))
const blocked = computed(() => {
	if (asking.value?.failed) {
		return countFailedText()
	}
	return button.value.reason ?? (asking.value?.sending ? t('honeycomb', 'Still running') : null)
})
const lines = computed(() => (asking.value?.counts ? contentsLines(asking.value.counts) : []))
</script>

<template>
	<ConfirmDialog
		v-if="asking !== null"
		:title="confirmTitleText(asking.target.name)"
		:confirmLabel="button.label"
		:confirmBlocked="blocked"
		cancel
		danger
		focusCancel
		@confirm="fireAndLog(props.flow.confirm(), 'Could not move the folder to the trash bin')"
		@cancel="props.flow.cancel()">
		<div class="folder-delete">
			<p v-if="asking.failed" class="folder-delete__failed">
				{{ countFailedText() }}
				<NcButton variant="tertiary" v-bind="tip(tryAgainText())" @click="fireAndLog(props.flow.countAgain(), 'Could not count what is in the folder')">
					{{ tryAgainText() }}
				</NcButton>
			</p>
			<template v-else>
				<p v-for="line in lines" :key="line" class="folder-delete__line">
					{{ line }}
				</p>
				<NcCheckboxRadioSwitch
					v-if="(asking.counts?.shares ?? 0) > 0"
					:modelValue="asking.ticked"
					v-bind="tip(endSharesText())"
					@update:modelValue="props.flow.tick($event)">
					{{ endSharesText() }}
				</NcCheckboxRadioSwitch>
				<p v-if="button.reason !== null" class="folder-delete__reason">
					{{ button.reason }}
				</p>
			</template>
		</div>
	</ConfirmDialog>
</template>

<style scoped>
.folder-delete {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	min-width: 0;
	overflow-wrap: anywhere;
}

.folder-delete__line,
.folder-delete__failed {
	margin: 0;
}

.folder-delete__reason {
	margin: 0;
	color: var(--color-text-maxcontrast);
}
</style>
