<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { NewsSection } from '../whatsnew/news.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import WhatsNewReleases from '../whatsnew/WhatsNewReleases.vue'
import { ISSUES_URL, readAppVersion, releaseNotesUrl } from '../shared/app-version.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** Copies the versions for a bug report and tells how it went. */
	copyVersion: () => Promise<void>
	/** What is new per release up to the installed one, newest first (SETTINGS-001.46). */
	releases: readonly NewsSection[]
}>()

const version = readAppVersion()
</script>

<template>
	<template v-if="version !== null">
		<p class="about-settings__version">
			{{ version.honeycomb }}
		</p>
		<p v-if="version.nextcloud !== null" class="about-settings__nextcloud settings-text">
			{{ t('honeycomb', 'Nextcloud {version}', { version: version.nextcloud }) }}
		</p>
		<div class="about-settings__actions">
			<NcButton v-bind="tip(t('honeycomb', 'Copy version'))" @click="props.copyVersion()">
				{{ t('honeycomb', 'Copy version') }}
			</NcButton>
			<a
				class="about-settings__link"
				:href="ISSUES_URL"
				target="_blank"
				rel="noopener noreferrer"
				v-bind="tip(t('honeycomb', 'Report a problem'), undefined, true)">{{ t('honeycomb', 'Report a problem') }}</a>
		</div>
		<WhatsNewReleases v-if="props.releases.length > 0" :releases="props.releases" />
		<a
			class="about-settings__link"
			:href="releaseNotesUrl(version)"
			target="_blank"
			rel="noopener noreferrer"
			v-bind="tip(t('honeycomb', 'Every change on GitHub'), undefined, true)">{{ t('honeycomb', 'Every change on GitHub') }}</a>
	</template>
	<template v-else>
		<p class="settings-text">
			{{ t('honeycomb', 'Version unknown. Reload the page; if it stays, tell your admin.') }}
		</p>
		<a
			class="about-settings__link"
			:href="ISSUES_URL"
			target="_blank"
			rel="noopener noreferrer"
			v-bind="tip(t('honeycomb', 'Report a problem'), undefined, true)">{{ t('honeycomb', 'Report a problem') }}</a>
	</template>
</template>

<style scoped src="./settings-text.css" />

<style scoped>
.about-settings__version {
	font-size: 28px;
	font-weight: bold;
	line-height: 1.2;
}

.about-settings__nextcloud {
	color: var(--color-text-maxcontrast);
}

.about-settings__actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(3 * var(--default-grid-baseline));
	margin-block-start: calc(2 * var(--default-grid-baseline));
}

.about-settings__link {
	display: inline-flex;
	align-items: center;
	min-height: var(--default-clickable-area);
}
</style>
