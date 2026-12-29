// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopySource } from './immich-copy-pictures.ts'
import type { NameTemplate } from './name-template/parse.ts'

import { collisionSuffixes } from './name-template/collisions.ts'
import { renderPicture } from './name-template/render.ts'

/** The pattern the move to Nextcloud starts with: year, month in the user's language and event, then the move's file name with a 4-digit number (IMMICH-008.4). */
export const BY_MONTH_AND_EVENT = '{date:%Y}/{date:%m}_{date:%B}/{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number:4}.{ext}'

/** The target folder the move to Nextcloud starts with. */
export const DEFAULT_COPY_TARGET = '/Photos'

const JPEG_SIDECAR = /^jpe?g\.xmp$/i

/** What a copy renders with: the template, the event as job code, the month names' language and whether the event keeps one folder (IMMICH-008.6). */
export interface CopyNaming {
	readonly template: NameTemplate
	readonly jobCode: string
	readonly language: string
	readonly keepEventTogether: boolean
}

/** A picture's new folder below the target and new name, its members' extensions as rendered, and its suffix within the copy. */
export interface RenderedCopy {
	readonly source: CopySource
	readonly folder: string
	readonly name: string
	readonly extensions: readonly string[]
	/** The sidecar's extension (`RAF.xmp`) when the decision has anything to carry, else null. */
	readonly sidecar: string | null
	/** The suffix two pictures of this copy with the same name need (`-2`), else null. */
	readonly suffix: number | null
}

/** What the target holds at a picture's name: the check endpoint's answer (IMMICH-008.11). */
export interface CheckAnswer {
	readonly state: 'new' | 'identical' | 'conflict'
	readonly suffix: number | null
	/** Where a verified copy of the picture lies already, below the user's files (IMMICH-008.32). */
	readonly before?: string
}

/** The state of a picture whose verified copy lies at another path. */
export const COPIED_BEFORE = 'before'

/** A picture's state in the move summary (IMMICH-008.10). */
export type CopyRowState = 'new' | 'same' | 'conflict' | 'skipped' | 'identical' | typeof COPIED_BEFORE

/** How the user resolves a conflict; a copy never replaces. */
export type ConflictChoice = 'suffix' | 'skip'

/** One row of the move summary: the rendered picture, its state, the name it will have and whether it is copied. */
export interface PlannedCopy extends RenderedCopy {
	readonly state: CopyRowState
	/** The name the request sends, with the copy's own suffix. */
	readonly requestName: string
	/** The name it lands under, with the suffix of a conflict. */
	readonly shownName: string
	readonly copies: boolean
	/** Where the earlier copy lies that counts instead, else null (IMMICH-008.32). */
	readonly before: string | null
}

/** Renders every picture: names from its own capture time, folders from the earliest one while the event keeps one folder, suffixes for names taken twice (IMMICH-008.6). */
export function renderCopies(sources: readonly CopySource[], naming: CopyNaming): RenderedCopy[] {
	const times = sources.map(({ facts }) => facts.captureTime ?? facts.mtime)
	const earliest = times.length === 0 ? 0 : Math.min(...times)
	const rendered = sources.map((source, index) => {
		const move = { jobCode: naming.jobCode, language: naming.language, sequence: index + 1 }
		const files = source.members.map(({ extension }) => ({ extension, subfolder: null }))
		const own = renderPicture(naming.template, source.facts, files, move)
		const folder = naming.keepEventTogether ? renderPicture(naming.template, { ...source.facts, captureTime: earliest }, files, move).folder : own.folder
		const extensions = own.files.map(({ extension }) => extension)
		return { source, folder, name: own.files[0]!.name, extensions, sidecar: carries(source) ? `${extensions[0]}.xmp` : null, files: own.files.map((file) => ({ ...file, folder })) }
	})
	const suffixes = collisionSuffixes(rendered.map(({ files }) => files))
	return rendered.map(({ files: _files, ...copy }, index) => ({ ...copy, suffix: suffixes[index] ?? null }))
}

/** The name a rendered picture is sent with: its name and its suffix within the copy. */
export function requestName(copy: RenderedCopy): string {
	return copy.suffix === null ? copy.name : `${copy.name}-${copy.suffix}`
}

/** The move summary: each rendered picture with what the target holds and the user's choice for a conflict; one copied before stays out unless it is copied again (IMMICH-008.10, IMMICH-008.32). */
export function planCopies(rendered: readonly RenderedCopy[], answers: readonly CheckAnswer[], choiceOf: (key: string) => ConflictChoice, isAgain: (key: string) => boolean = () => false): PlannedCopy[] {
	return rendered.map((copy, index) => {
		const answer = answers[index] ?? { state: 'new', suffix: null }
		const name = requestName(copy)
		if (answer.before !== undefined && !isAgain(copy.source.key)) {
			return { ...copy, state: COPIED_BEFORE, requestName: name, shownName: name, copies: false, before: answer.before }
		}
		const state: CopyRowState = answer.state === 'identical'
			? 'identical'
			: answer.state === 'conflict'
				? (choiceOf(copy.source.key) === 'skip' ? 'skipped' : 'conflict')
				: copy.suffix === null ? 'new' : 'same'
		const shownName = state === 'conflict' && answer.suffix !== null ? `${name}-${answer.suffix}` : name
		return { ...copy, state, requestName: name, shownName, copies: state !== 'identical' && state !== 'skipped', before: null }
	})
}

/** The counts of the summary's views and the confirmation: photos and files copied, their bytes, conflicts and those not copied. */
export function copyCounts(plan: readonly PlannedCopy[]) {
	const copied = plan.filter(({ copies }) => copies)
	return {
		photos: copied.length,
		files: copied.reduce((sum, copy) => sum + copy.extensions.length + (copy.sidecar === null ? 0 : 1), 0),
		bytes: copied.reduce((sum, copy) => sum + copy.source.bytes, 0),
		conflicts: plan.filter(({ state }) => state === 'conflict' || state === 'skipped').length,
		notCopied: plan.length - copied.length,
		identical: plan.filter(({ state }) => state === 'identical').length,
	}
}

/** The target subfolders and how many pictures land in each, in the order they first appear (IMMICH-008.3). */
export function landingFolders(rendered: readonly RenderedCopy[]): { readonly folder: string, readonly count: number }[] {
	const counts = new Map<string, number>()
	for (const { folder } of rendered) {
		counts.set(folder, (counts.get(folder) ?? 0) + 1)
	}
	return [...counts].map(([folder, count]) => ({ folder, count }))
}

/** Whether the decision has anything a sidecar carries: a flag, a rating or a colour label (IMMICH-008.17). */
function carries({ decision }: CopySource): boolean {
	return decision.flag !== 'unflagged' || decision.rating > 0 || decision.colourLabel !== null
}

/** Whether the sidecar of this extension (`jpg.xmp`) is a JPEG's alone, which hides what the JPEG embeds and so follows the copy (IMMICH-008.28). */
export function followsCopy(sidecarExtension: string): boolean {
	return JPEG_SIDECAR.test(sidecarExtension)
}
