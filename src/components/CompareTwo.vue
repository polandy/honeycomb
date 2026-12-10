<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CompareCommand } from '../logic/compare-keys.ts'
import type { Side } from '../logic/compare-pair.ts'
import type { Decision, Flag } from '../logic/decision.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PreviewAnalysis } from '../series/compare-analysis.ts'
import type { LoadedFaces } from '../series/compare-faces.ts'
import type { PeakingWorker } from '../series/compare-peaking.ts'
import type { CompareOrigin, NextCandidate } from '../series/compare-two.ts'
import type { ObserveSize } from '../shared/observe-size.ts'
import type { ToolbarToggles, ZoomStep } from './CompareToolbar.vue'

import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import CompareHelp from './CompareHelp.vue'
import CompareInfo from './CompareInfo.vue'
import ComparePane from './ComparePane.vue'
import CompareToolbar from './CompareToolbar.vue'
import FileKindChip from './FileKindChip.vue'
import FlagButtons from './FlagButtons.vue'
import ModalPanel from './ModalPanel.vue'
import { exifRows, pictureFacts } from '../logic/compare-exif.ts'
import { compareCommand } from '../logic/compare-keys.ts'
import { activeSide, otherSide } from '../logic/compare-pair.ts'
import { imageSize, zoomLevel } from '../logic/compare-view.ts'
import { imageMember, isEmbeddedPreview, loupeSources } from '../logic/image-tiers.ts'
import { fileKind } from '../logic/pair-badge.ts'
import { useCompareStage } from '../series/compare-stage.ts'
import { useCompareTools } from '../series/compare-tools.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatDateTimeSeconds, t } from '../shared/l10n.ts'

const props = defineProps<{
	pictures: readonly [Picture<ListingEntry>, Picture<ListingEntry>]
	origin: CompareOrigin
	/** The series' place from the series compare, else null. */
	place: { position: number, count: number } | null
	decisionOf: (picture: Picture<ListingEntry>) => Decision
	winnerOn: boolean
	next: NextCandidate | null
	/** The flow's last status, shown when it changes. */
	message: string
	canUndo: boolean
	imageUrl: ImageUrlFor
	observeSize: ObserveSize
	devicePixelRatio: () => number
	/** The histogram and clipping masks of a preview URL. */
	analyse: (url: string) => Promise<PreviewAnalysis>
	/** Starts the focus peaking worker. */
	startPeaking: () => PeakingWorker
	/** The face regions of a picture's XMP. */
	loadFaces: (picture: Picture<ListingEntry>) => Promise<LoadedFaces>
	/** Where it mounts: inside the loupe when opened from it. */
	container?: string
}>()

const emit = defineEmits<{
	decide: [side: Side, flag: Flag]
	swap: []
	nextCandidate: [active: Side]
	winner: []
	undo: []
	close: []
}>()

/** Below this width the photos stack and the EXIF table starts hidden (SERIES-010.14). */
const NARROW = 560

const LETTERS = ['A', 'B'] as const
const SIDES: readonly Side[] = [0, 1]

const root = useTemplateRef<HTMLElement>('root')
const stageElement = useTemplateRef<HTMLElement>('stageElement')
const stageSize = shallowRef<Size | null>(null)
const previews = shallowRef(new Map<string, Size>())
const analyses = shallowRef(new Map<string, PreviewAnalysis>())
const requested = new Set<string>()
const status = shallowRef('')
const helpOpen = shallowRef(false)
/** The key press the list was open for, which the list or its dialog may have closed before the view sees it. */
let helpKey: KeyboardEvent | null = null
function noteHelpKey(event: KeyboardEvent) {
	helpKey = helpOpen.value ? event : null
}
onMounted(() => window.addEventListener('keydown', noteHelpKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', noteHelpKey, true))
const overlays = shallowRef({ info: true, histogram: false, clipping: false, peaking: false, hint: false })

const sources = computed(() => [loupeSources(imageMember(props.pictures[0]), props.imageUrl), loupeSources(imageMember(props.pictures[1]), props.imageUrl)] as const)
/** A side's photo size, from the listing turned to its loaded preview. */
const imageOf = (side: Side): Size => imageSize(imageMember(props.pictures[side]), previews.value.get(sources.value[side].preview) ?? null)
const images = computed((): readonly [Size, Size] => [imageOf(0), imageOf(1)])
const stage = useCompareStage(() => images.value, props.devicePixelRatio)
const pair = stage.pair
const active = computed(() => activeSide(pair.value))

const stacked = computed(() => stageSize.value !== null && (stageSize.value.width < NARROW || stageSize.value.height > stageSize.value.width))
const compact = computed(() => stageSize.value !== null && stageSize.value.width < NARROW)

let stopObserving = () => {}
onMounted(() => {
	stopObserving = props.observeSize(stageElement.value!, (width, height) => {
		overlays.value = stageSize.value === null && width < NARROW ? { ...overlays.value, info: false } : overlays.value
		stageSize.value = { width, height }
	})
	root.value?.querySelector<HTMLElement>('.compare-two__pane')?.focus()
})
onBeforeUnmount(() => stopObserving())

watch(() => props.message, (message) => {
	status.value = message
})
watch(() => props.pictures, (now, before) => {
	if (now[0] === before[1] && now[1] === before[0]) {
		stage.swap()
	}
})

const originText = computed(() => ({
	selection: t('honeycomb', 'From a selection of 2'),
	series: t('honeycomb', 'From the series compare · series {position} of {count}', { position: (props.place?.position ?? 0) + 1, count: props.place?.count ?? 0 }),
	loupe: t('honeycomb', 'From the loupe'),
})[props.origin])

/** The zoom chip of a side: "Fit · 23 %", "100 %", or "Preview 100 %" from a RAW's embedded preview. */
function zoomTextOf(side: Side): string {
	const view = pair.value.views[side]
	const level = Math.round(zoomLevel(view, stage.geometries.value[side]) * 100)
	if (view.fit) {
		return t('honeycomb', 'Fit · {level} %', { level })
	}
	return isEmbeddedPreview(props.pictures[side]) ? t('honeycomb', 'Preview {level} %', { level }) : t('honeycomb', '{level} %', { level })
}

const zoomStep = computed((): ZoomStep | null => {
	const view = pair.value.views[active.value]
	const level = Math.round(zoomLevel(view, stage.geometries.value[active.value]) * 100)
	return view.fit ? 'fit' : level === 100 ? 1 : level === 200 ? 2 : null
})
const tools = useCompareTools({
	pictures: () => props.pictures,
	fullUrls: () => [sources.value[0].full, sources.value[1].full],
	views: () => pair.value.views,
	geometries: () => stage.geometries.value,
	peakingOn: () => overlays.value.peaking,
	hintOn: () => overlays.value.hint,
	zoomText: (side) => zoomTextOf(side),
	show: stage.show,
	say: (message) => { status.value = message },
	startPeaking: props.startPeaking,
	loadFaces: props.loadFaces,
})

const toggles = computed((): ToolbarToggles => ({ linked: pair.value.linked, winner: props.winnerOn, ...overlays.value }))
const exif = computed(() => exifRows(pictureFacts(props.pictures[0]), pictureFacts(props.pictures[1]), formatDateTimeSeconds))

/** A pane's sides: its own side by side, the shown photo in blink, B under A in wipe. */
function layersOf(pane: Side): readonly Side[] {
	const { mode, shown } = pair.value
	return mode === 'side' ? [pane] : mode === 'blink' ? [shown] : [1, 0]
}

/** Analyses each shown photo's large preview once, for the histogram and clipping. */
function analyseShown() {
	for (const side of SIDES) {
		const url = sources.value[side].preview
		if (requested.has(url)) {
			continue
		}
		requested.add(url)
		fireAndLog(props.analyse(url).then((analysis) => {
			analyses.value = new Map(analyses.value).set(url, analysis)
		}, (error: unknown) => {
			status.value = t('honeycomb', 'The histogram of {name} could not be computed.', { name: props.pictures[side].baseName })
			throw error
		}), 'Could not analyse a preview')
	}
}
watch([() => overlays.value.histogram || overlays.value.clipping, sources], ([on]) => on && analyseShown())
const shownAnalyses = computed(() => [analyses.value.get(sources.value[0].preview) ?? null, analyses.value.get(sources.value[1].preview) ?? null] as const)

/** Turns a toolbar toggle; winner mode is the flow's. */
function toggle(which: keyof ToolbarToggles) {
	if (which === 'winner') {
		emit('winner')
	} else if (which === 'linked') {
		run({ kind: 'link' })
	} else {
		overlays.value = { ...overlays.value, [which]: !overlays.value[which] }
	}
}

/** The commands the view handles itself rather than the stage. */
const OWN_COMMANDS: Partial<Record<CompareCommand['kind'], () => void>> = {
	escape: () => (pair.value.mode === 'side' ? emit('close') : stage.mode('side')),
	swap: () => emit('swap'),
	winner: () => emit('winner'),
	'next-candidate': () => emit('nextCandidate', active.value),
	info: () => toggle('info'),
	histogram: () => toggle('histogram'),
	clipping: () => toggle('clipping'),
	peaking: () => toggle('peaking'),
	face: () => tools.jump('face'),
	eyes: () => tools.jump('eyes'),
	help: () => { helpOpen.value = true },
	undo: () => emit('undo'),
}

/** Runs a key's or button's command. */
function run(command: CompareCommand) {
	if (command.kind === 'flag') {
		emit('decide', active.value, command.flag)
		return
	}
	const own = OWN_COMMANDS[command.kind]
	if (own !== undefined) {
		own()
		return
	}
	stage.command(command)
	if (command.kind === 'link') {
		status.value = pair.value.linked
			? t('honeycomb', 'Linked: both photos move together; the offset you made is kept.')
			: t('honeycomb', 'Unlinked: a drag, zoom or click moves only the photo you touch. Link again keeps the offset.')
	} else if (command.kind === 'tab') {
		root.value?.querySelectorAll<HTMLElement>('.compare-two__pane')[pair.value.mode === 'side' ? active.value : 0]?.focus()
	}
}

/** The view's keys; a focused button keeps Space and Enter, and Tab moves the active photo only from a photo. */
function onKeydown(event: KeyboardEvent) {
	const target = event.target instanceof HTMLElement ? event.target : null
	if (helpOpen.value || event === helpKey) {
		return
	}
	if ((event.key === ' ' || event.key === 'Enter') && (target?.closest('button') ?? null) !== null) {
		return
	}
	const command = compareCommand(event)
	const onPane = target?.classList.contains('compare-two__pane') ?? false
	if (command === null || (command.kind === 'tab' && (!onPane || pair.value.mode === 'blink'))) {
		return
	}
	event.preventDefault()
	run(command)
}

/** A pane's accessible name: its photo and zoom. */
function paneLabel(pane: Side): string {
	const side = layersOf(pane).at(-1)!
	return t('honeycomb', 'Photo {side}, {name}, zoom {zoom}', { side: LETTERS[side], name: props.pictures[side].baseName, zoom: zoomTextOf(side) })
}
</script>

<template>
	<ModalPanel
		class="compare-two-dialog"
		:title="t('honeycomb', 'Compare 2 photos')"
		size="full"
		locked
		:container="props.container">
		<div
			ref="root"
			class="compare-two"
			:class="{ 'compare-two--compact': compact }"
			@keydown="onKeydown">
			<div class="compare-two__head">
				<NcButton
					variant="tertiary"
					:aria-label="t('honeycomb', 'Close')"
					:title="t('honeycomb', 'Close (Esc)')"
					@click="emit('close')">
					<template #icon>
						<AppIcon name="close" />
					</template>
				</NcButton>
				<span class="compare-two__origin">{{ originText }}</span>
				<NcButton
					variant="tertiary"
					:aria-label="t('honeycomb', 'Keyboard shortcuts')"
					:title="t('honeycomb', 'Keyboard shortcuts (?)')"
					@click="helpOpen = true">
					?
				</NcButton>
			</div>
			<CompareToolbar
				:mode="pair.mode"
				:zoom="zoomStep"
				:zoomText="zoomTextOf(active)"
				:toggles="toggles"
				:other="LETTERS[otherSide(pair.shown)]"
				:compact="compact"
				:noFaces="tools.noFaces.value"
				@mode="stage.mode"
				@flip="run({ kind: 'blink' })"
				@zoom="stage.zoomTo"
				@toggle="toggle"
				@swap="emit('swap')"
				@jump="tools.jump" />
			<div ref="stageElement" class="compare-two__stage" :class="{ 'compare-two__stage--stacked': stacked }">
				<ComparePane
					v-for="pane in stage.paneSides.value"
					:key="pane"
					:pane="pane"
					:layers="layersOf(pane)"
					:pair="pair"
					:geometries="stage.geometries.value"
					:sources="sources"
					:analyses="shownAnalyses"
					:histogram="overlays.histogram"
					:clipping="overlays.clipping"
					:peaking="tools.masks.value"
					:active="pair.mode === 'side' && active === pane"
					:label="paneLabel(pane)"
					:observeSize="props.observeSize"
					@size="stage.measure(pane, $event)"
					@gesture="stage.gesture(pane, $event)"
					@wheel="(point, deltaY, deltaMode, pinch) => stage.wheel(pane, point, deltaY, deltaMode, pinch)"
					@activate="stage.activate"
					@navigate="stage.navigate"
					@wipe="stage.wipeTo"
					@preview="(side, size) => { previews = new Map(previews).set(sources[side].preview, size) }" />
			</div>
			<div class="compare-two__captions">
				<div
					v-for="side in SIDES"
					:key="side"
					class="compare-two__caption"
					:class="{ 'compare-two__caption--active': active === side }">
					<span class="compare-two__name">{{ LETTERS[side] }} · {{ props.pictures[side].baseName }}</span>
					<FileKindChip :kind="fileKind(props.pictures[side], props.decisionOf(props.pictures[side]).keepRaw)" labelled />
					<span v-if="tools.notes.value[side] !== null" class="compare-two__note">{{ tools.notes.value[side] }}</span>
					<FlagButtons :flag="props.decisionOf(props.pictures[side]).flag" :subject="LETTERS[side]" @flag="emit('decide', side, $event)" />
				</div>
			</div>
			<div class="compare-two__status">
				<span aria-live="polite">{{ status }}</span>
				<template v-if="props.winnerOn || props.next !== null">
					<span class="compare-two__next">{{ props.next === null ? t('honeycomb', 'No candidate left') : t('honeycomb', 'Next candidate: {name} · {left} left', { name: props.next.name, left: props.next.left }) }}</span>
					<NcButton variant="secondary" :disabled="props.next === null" @click="emit('nextCandidate', active)">
						{{ t('honeycomb', 'Next candidate') }}
					</NcButton>
				</template>
				<NcButton variant="secondary" :disabled="!props.canUndo" @click="emit('undo')">
					{{ t('honeycomb', 'Undo') }}
				</NcButton>
			</div>
			<CompareInfo v-if="overlays.info" :rows="exif" />
			<CompareHelp v-if="helpOpen" :container="props.container ?? 'body'" @close="helpOpen = false" />
		</div>
	</ModalPanel>
</template>

<style scoped>
.compare-two {
	display: flex;
	flex-direction: column;
	gap: 8px;
	height: 100%;
	min-height: 0;
}

.compare-two__head,
.compare-two__status,
.compare-two__captions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	align-items: center;
}

.compare-two__origin {
	flex: 1;
	color: var(--color-text-maxcontrast);
}

.compare-two__stage {
	display: grid;
	flex: 1;
	grid-auto-flow: column;
	grid-auto-columns: 1fr;
	gap: 8px;
	min-height: 240px;
}

.compare-two__stage--stacked {
	grid-auto-flow: row;
	grid-auto-rows: 1fr;
}

.compare-two__captions {
	display: grid;
	grid-template-columns: 1fr 1fr;
}

.compare-two__stage--stacked + .compare-two__captions {
	grid-template-columns: 1fr;
}

.compare-two__caption {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	align-items: center;
	min-width: 0;
}

.compare-two__caption--active .compare-two__name {
	font-weight: bold;
}

.compare-two__note {
	padding: 0 6px;
	border-radius: var(--border-radius-element);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-weight: bold;
}

.compare-two__next {
	color: var(--color-text-maxcontrast);
}

/* Touch targets of at least 44 px on a narrow or touch screen (SERIES-010.14). */
.compare-two--compact :deep(button),
.compare-two--compact :deep([role='slider']) {
	min-height: 44px;
}

@media (pointer: coarse) {
	.compare-two :deep(button) {
		min-height: 44px;
	}
}
</style>
