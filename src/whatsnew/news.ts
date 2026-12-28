// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the app shows after an update (spec APP-007).
import type { WhatsNew, WhatsNewPoint } from './whatsnew.ts'

import { compareVersions, isVersion, parseWhatsNew, WhatsNewError } from './whatsnew.ts'

const NOTICE_VERSIONS = 3
const NOTICE_POINTS = 3
/** The place of a point that has no single one. */
const EVERYWHERE = 'everywhere'

/** One version and its points. */
export interface NewsSection {
	version: string
	points: WhatsNewPoint[]
}

/** What to show, and the seen version to store: at once when there is no section, else when the notice is left. */
export interface News {
	sections: NewsSection[]
	seen: string | null
}

/** The parsed file, or null when it cannot be read: the app then shows nothing and never breaks the page. */
export function readWhatsNew(source: string): WhatsNew | null {
	try {
		return parseWhatsNew(source)
	} catch (error) {
		if (error instanceof WhatsNewError) {
			return null
		}
		throw error
	}
}

/** Sections after the seen version up to the running one, newest first. */
export function newsAfterUpdate(whatsNew: WhatsNew | null, running: string, seen: string | null): News {
	const stored = seen !== null && isVersion(seen) ? seen : null
	if (!isVersion(running)) {
		return { sections: [], seen: stored }
	}
	if (stored === null) {
		return { sections: [], seen: running }
	}
	if (whatsNew === null || compareVersions(running, stored) <= 0) {
		return { sections: [], seen: stored }
	}
	const sections = everyRelease(whatsNew, running)
		.filter(({ version }) => compareVersions(version, stored) > 0)
		.map(({ version, points }) => ({ version, points: points.slice(0, NOTICE_POINTS) }))
	return { sections: sections.slice(0, NOTICE_VERSIONS), seen: running }
}

/** Every release with points up to the running one, newest first, with all its points. */
export function everyRelease(whatsNew: WhatsNew | null, running: string): NewsSection[] {
	if (whatsNew === null || !isVersion(running)) {
		return []
	}
	const [language = ''] = whatsNew.languages
	return whatsNew.sections
		.filter(({ version }) => compareVersions(version, running) <= 0)
		.toSorted((first, second) => compareVersions(second.version, first.version))
		.map(({ version, points }) => ({ version, points: points[language] ?? [] }))
		.filter(({ points }) => points.length > 0)
}

/** The heading of a point: its title without the full stop. */
export function headingOf(point: WhatsNewPoint): string {
	return point.title.replace(/\.$/, '')
}

/** The way to a point as the app writes one, null for a thing without a single place. */
export function placeOf(point: WhatsNewPoint): string | null {
	return point.place === EVERYWHERE ? null : point.place.replaceAll(' > ', ' › ')
}
