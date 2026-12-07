<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { statusRegion } from '../shared/status-region.ts'

// The span's key puts a repeated text in a fresh node, so a screen reader reads it again (APP-005.6).
const { message, serial } = statusRegion
</script>

<template>
	<div
		class="hidden-visually"
		role="status"
		aria-live="polite"
		aria-atomic="true">
		<span :key="serial">{{ message }}</span>
	</div>
</template>
