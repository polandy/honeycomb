<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SourceEntry } from '../logic/listing.ts'
import type { FileKind } from '../logic/pair-badge.ts'
import type { Picture } from '../logic/pairing.ts'
import type { CopyEntry } from './copy-entries.ts'

import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from '../components/AppIcon.vue'
import BusyButton from '../components/BusyButton.vue'
import FileKindChip from '../components/FileKindChip.vue'
import InfoOverlayButton from '../components/InfoOverlayButton.vue'
import EditChips from './EditChips.vue'
import EditGlyph from './EditGlyph.vue'
import { infoOverlayText } from '../loupe/info-overlay-text.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { vEntry } from './aria-disabled.ts'
import { COPY_OPENER } from './copy-focus.ts'
import { EDIT_SCREEN, useEditContext } from './edit-context.ts'
import { resetText, savingText, whatIsSavedText } from './edit-text.ts'
import { exportText, exportTip } from './export-text.ts'

const props = defineProps<{
	picture: Picture<SourceEntry>
	name: string
	kind: FileKind
	/** Whether the screen has room for the name; the tools stand in the rail then, else in the ⋮ menu. */
	wide: boolean
	canUndo: boolean
	canRedo: boolean
	/** Whether a save runs. */
	saving: boolean
	/** Why nothing can change now, null while it can. */
	waitText: string | null
	/** Whether the photo cannot be edited, which leaves only *Cancel*. */
	cancelOnly: boolean
	/** *Copy settings*, *Paste settings* and *Copy to next*. */
	copying: readonly CopyEntry[]
}>()

const emit = defineEmits<{
	cancel: []
	undo: []
	redo: []
	reset: []
	/** Saves and opens *Export*. */
	export: []
	/** Opens *What is saved*. */
	saved: []
	done: []
}>()

const infoOverlay = useEditContext()?.infoOverlay

/** The tooltip of *Undo* or *Redo*, which says why it cannot run. */
const stepTip = (can: boolean, label: string, none: string, key: string) => tip(props.waitText ?? (can ? label : none), props.waitText === null && can ? key : undefined)
</script>

<template>
	<header class="edit-title-row" :class="{ 'edit-title-row--wide': props.wide }">
		<NcButton
			class="edit-title-row__cancel"
			variant="secondary"
			:aria-disabled="props.saving ? 'true' : undefined"
			v-bind="tip(props.saving ? savingText() : t('honeycomb', 'Close without saving the changes'))"
			@click="props.saving || emit('cancel')">
			{{ t('honeycomb', 'Cancel') }}
		</NcButton>
		<div v-if="props.wide" class="edit-title-row__photo">
			<h2 class="edit-title-row__name">
				{{ props.name }}
			</h2>
			<FileKindChip labelled :kind="props.kind" />
		</div>
		<span class="edit-title-row__chips">
			<EditChips :picture="props.picture" edit />
		</span>
		<template v-if="!props.cancelOnly">
			<NcButton
				variant="tertiary"
				:aria-label="t('honeycomb', 'Undo')"
				:aria-disabled="props.canUndo && props.waitText === null ? undefined : 'true'"
				v-bind="stepTip(props.canUndo, t('honeycomb', 'Undo'), t('honeycomb', 'Nothing to undo'), keyCap('undo'))"
				@click="props.canUndo && props.waitText === null && emit('undo')">
				<template #icon>
					<AppIcon name="undo" />
				</template>
			</NcButton>
			<NcButton
				variant="tertiary"
				:aria-label="t('honeycomb', 'Redo')"
				:aria-disabled="props.canRedo && props.waitText === null ? undefined : 'true'"
				v-bind="stepTip(props.canRedo, t('honeycomb', 'Redo'), t('honeycomb', 'Nothing to redo'), keyCap('redo'))"
				@click="props.canRedo && props.waitText === null && emit('redo')">
				<template #icon>
					<AppIcon class="edit-title-row__redo" name="undo" />
				</template>
			</NcButton>
			<span class="edit-title-row__space" />
			<InfoOverlayButton v-if="props.wide" />
			<NcActions
				v-if="!props.wide"
				forceMenu
				:container="EDIT_SCREEN"
				:ariaLabel="t('honeycomb', 'More')"
				v-bind="{ ...tip(t('honeycomb', 'More')), [COPY_OPENER]: '' }">
				<template #icon>
					<AppIcon name="more" />
				</template>
				<NcActionButton
					v-for="entry in props.copying"
					:key="entry.glyph"
					v-entry="{ tip: entry.tip, blocked: entry.blocked }"
					:class="{ 'edit-title-row__entry--blocked': entry.blocked }"
					:closeAfterClick="!entry.blocked"
					@click="entry.run()">
					<template #icon>
						<span class="edit-title-row__glyph"><EditGlyph :name="entry.glyph" /></span>
					</template>
					{{ entry.label }}
				</NcActionButton>
				<NcActionButton
					v-entry="{ tip: tip(props.waitText ?? resetText()), blocked: props.waitText !== null }"
					:class="{ 'edit-title-row__entry--blocked': props.waitText !== null }"
					:closeAfterClick="props.waitText === null"
					@click="props.waitText === null && emit('reset')">
					<template #icon>
						<span class="edit-title-row__glyph"><EditGlyph name="reset" /></span>
					</template>
					{{ resetText() }}
				</NcActionButton>
				<NcActionButton
					v-entry="{ tip: props.waitText === null ? tip(exportTip(), keyCap('export')) : tip(props.waitText), blocked: props.waitText !== null }"
					:class="{ 'edit-title-row__entry--blocked': props.waitText !== null }"
					:closeAfterClick="props.waitText === null"
					@click="props.waitText === null && emit('export')">
					<template #icon>
						<span class="edit-title-row__glyph"><EditGlyph name="export" /></span>
					</template>
					{{ exportText() }}
				</NcActionButton>
				<NcActionButton
					v-if="infoOverlay !== undefined"
					v-entry="{ tip: tip(infoOverlayText(), keyCap('info-overlay')), blocked: false }"
					closeAfterClick
					@click="infoOverlay.step()">
					<template #icon>
						<span class="edit-title-row__glyph"><EditGlyph name="photoInfo" /></span>
					</template>
					{{ infoOverlayText() }}
				</NcActionButton>
				<NcActionButton v-entry="{ tip: tip(whatIsSavedText()), blocked: false }" closeAfterClick @click="emit('saved')">
					<template #icon>
						<span class="edit-title-row__glyph"><EditGlyph name="code" /></span>
					</template>
					{{ whatIsSavedText() }}
				</NcActionButton>
			</NcActions>
			<BusyButton
				class="edit-title-row__done"
				variant="primary"
				:busyLabel="savingText()"
				:busy="props.saving"
				v-bind="tip(props.saving ? savingText() : t('honeycomb', 'Save the edit'), props.saving ? undefined : keyCap('edit-done'))"
				@click="emit('done')">
				{{ t('honeycomb', 'Done') }}
			</BusyButton>
		</template>
	</header>
</template>

<style scoped>
.edit-title-row {
	position: relative;
	display: flex;
	flex: none;
	align-items: center;
	gap: var(--default-grid-baseline);
	box-sizing: border-box;
	min-height: 48px;
	/* The chips measure this row to drop their words. */
	container-type: inline-size;
	padding: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 2);
	border-bottom: 1px solid var(--color-border);
}

.edit-title-row__photo {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	min-width: 0;
	padding-inline-start: calc(var(--default-grid-baseline) * 2);
}

.edit-title-row__name {
	overflow: hidden;
	margin: 0;
	font-size: var(--default-font-size);
	font-weight: bold;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.edit-title-row__space {
	flex: 1;
}

.edit-title-row [aria-disabled='true']:not(.edit-title-row__done),
.edit-title-row__entry--blocked :deep(button) {
	opacity: .5;
}

/* The mirrored undo arrow is the mockup's redo. */
.edit-title-row__redo {
	transform: scaleX(-1);
}

.edit-title-row__glyph {
	display: flex;
	align-items: center;
	justify-content: center;
	width: var(--default-clickable-area);
	height: var(--default-clickable-area);
}

/* As wide as "Saving…" with its spinner, so nothing moves while a save runs. */
.edit-title-row .edit-title-row__done {
	flex: none;
	width: calc(var(--default-grid-baseline) * 30);
}

/* A phone's row has no room beside the buttons: the chip hangs under it, over the photo, and moves nothing. */
@media (max-width: 520px) {
	.edit-title-row__chips {
		position: absolute;
		z-index: 1;
		top: 100%;
		inset-inline-start: calc(var(--default-grid-baseline) * 2);
		padding-top: var(--default-grid-baseline);
	}
}
</style>
