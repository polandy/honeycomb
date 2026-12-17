// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The versions the page data tells: honeycomb's, and the server's when known (APP-001.41). */
export interface AppVersion {
	readonly honeycomb: string
	readonly nextcloud: string | null
}

const REPOSITORY = 'https://github.com/polandy/honeycomb'

/** The attribute's text, null when it is missing or blank. */
function filled(value: string | undefined): string | null {
	const text = value?.trim() ?? ''
	return text === '' ? null : text
}

/** The versions of the page's root element; null while honeycomb's is missing or empty. */
export function readAppVersion(): AppVersion | null {
	const root = document.querySelector<HTMLElement>('[data-version]')
	const honeycomb = filled(root?.dataset.version)
	return honeycomb === null ? null : { honeycomb, nextcloud: filled(root?.dataset.nextcloudVersion) }
}

/** The line of the navigation footer. */
export function versionLabel(version: AppVersion): string {
	return `honeycomb ${version.honeycomb}`
}

/** The text a bug report takes: honeycomb's version and the server's when known. */
export function versionCopyText(version: AppVersion): string {
	return version.nextcloud === null ? versionLabel(version) : `${versionLabel(version)}, Nextcloud ${version.nextcloud}`
}

/** The release notes of the installed version. */
export function releaseNotesUrl(version: AppVersion): string {
	return `${REPOSITORY}/releases/tag/v${version.honeycomb}`
}

/** Where a problem is reported. */
export const ISSUES_URL = `${REPOSITORY}/issues`
