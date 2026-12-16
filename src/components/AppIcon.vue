<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script lang="ts">
/** The mockup's stroke icons (docs/dev/mockup/index.html, IC), drawn in the current text colour. */
const PATHS = {
	back: 'M19 12H5M11 6l-6 6 6 6',
	blink: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6zM12 12m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
	wipe: 'M3 5h18v14H3zM12 3v18',
	link: 'M10 14l4-4M11 7l1.5-1.5a3.5 3.5 0 0 1 5 5L16 12M13 17l-1.5 1.5a3.5 3.5 0 0 1-5-5L8 12',
	browse: 'M4 4h16v16H4zM4 9.5h16M4 14.5h16',
	check: 'M5 12l5 5 9-10',
	chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
	chevronLeft: 'M15 6l-6 6 6 6',
	chevronRight: 'M9 6l6 6-6 6',
	clock: 'M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 8v4l3 2',
	close: 'M6 6l12 12M18 6 6 18',
	down: 'M12 5v14M5 12l7 7 7-7',
	compare: 'M3 5h8v14H3zM13 5h8v14h-8z',
	duplicates: 'M9 9h11v11H9zM4 15V4h11M12 13h5M12 16h5',
	expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
	film: 'M3 6h18v12H3zM8 6v12M16 6v12',
	filter: 'M3 5h18l-7 8v6l-4-2v-4z',
	flag: 'M5 3v18M5 4h11l-2 4 2 4H5',
	flagPick: 'M5 3v18M5 4h11l-2 4 2 4H5z',
	flagX: 'M5 3v18M5 4h11l-2 4 2 4H5M8 6l3 4M11 6l-3 4',
	flagOutline: 'M5 3v18M5 4h11l-2 4 2 4H5z',
	flagCross: 'M5 3v18M5 4h11l-2 4 2 4H5M8 6l3 4M11 6l-3 4M3 20 21 4',
	fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
	folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
	folders: 'M3 9a2 2 0 0 1 2-2h3l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 7V5a2 2 0 0 1 2-2h3l2 2h5a2 2 0 0 1 2 2v8',
	subfolders: 'M3 5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v3H3zM3 12h18v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
	home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
	info: 'M12 11v6M12 7.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
	menu: 'M4 6h16M4 12h16M4 18h16',
	merge: 'M6 4v6a4 4 0 0 0 4 4h8M14 10l4 4-4 4M6 20v-4',
	minus: 'M5 12h14',
	more: 'M5 12h.01M12 12h.01M19 12h.01',
	pin: 'M9 4h6M10 4v6l-3 4h10l-3-4V4M12 14v7',
	resume: 'M7 5v14l12-7z',
	review: 'M3 6l1.5 1.5L7 5M3 13l1.5 1.5L7 12M3 20l1.5 1.5L7 19M11 6h10M11 13h10M11 20h10',
	server: 'M3 4h18v6H3zM3 14h18v6H3zM7 7h.01M7 17h.01',
	plus: 'M12 5v14M5 12h14',
	open: 'M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5',
	move: 'M3 12h14M13 7l5 5-5 5M21 5v14',
	copy: 'M9 9h11v11H9zM5 15V5h10',
	select: 'M4 4h16v16H4zM8 12l3 3 5-6',
	series: 'M3 7h11v11H3zM7 3h11v11',
	shake: 'M2 12l3-5 3 10 3-10 3 10 3-10 3 5',
	sharp: 'M12 2v5M12 17v5M2 12h5M17 12h5M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
	tag: 'M3 12V4h8l10 10-8 8zM7.5 8h.01',
	search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
	settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 7m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
	user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
	zoom: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20M8 10.5h5M10.5 8v5',
	tree: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16',
	trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
	up: 'M12 19V5M5 12l7-7 7 7',
	download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
	rotateLeft: 'M9 4L5 8l4 4M5 8h9a5 5 0 0 1 0 10h-3',
	rotateRight: 'M15 4l4 4-4 4M19 8h-9a5 5 0 0 0 0 10h3',
	warn: 'M12 3 2 20h20zM12 10v4M12 17h.01',
	upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
	undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
	imageBroken: 'M4 4h16v16H4zM4 16l5-5 3 3M14 14l2-2 4 4M15 8h.01M3 21 21 3',
	lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
	live: 'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0',
	play: 'M8 5v14l11-7z',
	stack: 'M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4',
} as const

/** The icons drawn filled. */
const FILLED: ReadonlySet<IconName> = new Set(['flagPick', 'play'])

/** The name of one of the app's icons. */
export type IconName = keyof typeof PATHS
</script>

<script setup lang="ts">
const props = defineProps<{ name: IconName }>()
</script>

<template>
	<svg
		class="app-icon"
		:class="{ 'app-icon--filled': FILLED.has(props.name) }"
		viewBox="0 0 24 24"
		aria-hidden="true"
		focusable="false">
		<path :d="PATHS[props.name]" />
	</svg>
</template>

<style scoped>
.app-icon {
	width: 20px;
	height: 20px;
	flex-shrink: 0;
	fill: none;
	stroke: currentColor;
	stroke-width: 2;
	stroke-linecap: round;
	stroke-linejoin: round;
}

.app-icon--filled {
	fill: currentColor;
}
</style>
