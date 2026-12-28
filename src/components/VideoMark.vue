<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import AppIcon from './AppIcon.vue'
</script>

<!-- The play mark of a video's tile; the view that shows it places it. -->
<template>
	<span class="video-mark" aria-hidden="true"><AppIcon name="play" /><slot /></span>
</template>

<style scoped>
.video-mark {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 2px 6px;
	border-radius: var(--border-radius-pill);
	background: rgb(0 0 0 / 72%);
	color: #fff;
	font-size: 11px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
}

.video-mark .app-icon {
	width: 12px;
	height: 12px;
}
</style>
