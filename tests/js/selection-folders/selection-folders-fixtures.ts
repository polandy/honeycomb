// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyFacts, MemberFacts } from '../../../src/selection-folders/copy-class.ts'
import type { ScanApi } from '../../../src/selection-folders/scan-run.ts'
import type { LatestScan, ScannedFolder, ScanStatus } from '../../../src/selection-folders/selection-folders-api.ts'
import type { TagRun, TagStatus } from '../../../src/selection-folders/tag-run-api.ts'
import type { TagRunApi } from '../../../src/selection-folders/tag-run.ts'

/** The calls of a server without a scan run; a wait never ends. */
export function noRunCalls(): Pick<ScanApi, 'pause' | 'resume' | 'current' | 'dismiss' | 'wait'> {
	const unused = async () => Promise.reject(new Error('unused'))
	return { pause: unused, resume: unused, current: async () => null, dismiss: async () => undefined, wait: () => new Promise(() => undefined) }
}

/** A finished scan of `copies` copies; its run's state follows its end unless given. */
export function scanStatus(overrides: Partial<ScanStatus> = {}): ScanStatus {
	const ended = overrides.stopped === true ? 'stopped' : 'done'
	return {
		state: overrides.done === false ? 'running' : ended,
		scanId: 'scan1',
		pass: 'done',
		startedAt: 1_765_700_000,
		scannedAt: 1_765_700_100,
		stopped: false,
		done: true,
		copies: 3,
		level: 1,
		passes: { library: { done: 5, total: 5 }, copies: { done: 3, total: 3 }, match: { done: 3, total: 3 } },
		counts: { documentId: 1, contentHash: 1, exif: 0, left: 1 },
		finished: [100],
		...overrides,
	}
}

/** A photo file. */
export function member(fileId: number, path: string, contentHash: string | null = `h${fileId}`, raw = false): MemberFacts {
	return { fileId, path, contentHash, raw }
}

/** An identical copy of `/Photos/01-city-a/IMG_<id>.jpg`. */
export function copyFacts(overrides: Partial<CopyFacts> = {}): CopyFacts {
	return {
		fileId: 1,
		folderId: 100,
		members: [member(1, '/Photos/selektion-trip-a-2010/016-IMG_3107.jpg', 'same')],
		unreadable: false,
		rule: 'document-id',
		originals: [{ members: [member(10, '/Photos/01-city-a/IMG_3107.jpg', 'same')] }],
		pixels: null,
		excluded: false,
		notACopy: false,
		...overrides,
	}
}

/** A scanned folder. */
export function scannedFolder(overrides: Partial<ScannedFolder> = {}): ScannedFolder {
	return { folderId: 100, path: '/Photos/selektion-trip-a-2010', name: 'selektion-trip-a-2010', included: true, trip: null, kind: 'selection', scanned: true, ...overrides }
}

/** A last scan of one folder with a copy of every class. */
export function latest(): LatestScan {
	return {
		scan: scanStatus({ copies: 5, finished: [100, 200] }),
		folders: [scannedFolder(), scannedFolder({ folderId: 200, path: '/Photos/Auswahl 2011', name: 'Auswahl 2011' })],
		copies: [
			copyFacts(),
			copyFacts({ fileId: 2, members: [member(2, '/Photos/selektion-trip-a-2010/017-IMG_3111.jpg', 'resaved')], originals: [{ members: [member(11, '/Photos/02-city-b/IMG_3111.jpg', 'orig')] }], pixels: 'equal', rule: 'exif' }),
			copyFacts({ fileId: 3, members: [member(3, '/Photos/selektion-trip-a-2010/018-IMG_3355.jpg', 'cropped')], originals: [{ members: [member(12, '/Photos/02-city-b/IMG_3355.jpg', 'orig2')] }], pixels: 'differ' }),
			copyFacts({ fileId: 4, members: [member(4, '/Photos/selektion-trip-a-2010/019-IMG_3410.jpg', 'dng')], originals: [{ members: [member(13, '/Photos/03-city-c/IMG_3410.dng', 'raw', true)] }], rule: 'exif' }),
			copyFacts({ fileId: 5, folderId: 200, members: [member(5, '/Photos/Auswahl 2011/IMG_9.jpg', 'lonely')], rule: null, originals: [] }),
		],
	}
}

/** The last scan as the server sends it, with the etag of every photo file. */
export function latestWithEtags(): LatestScan {
	const scan = latest()
	const tagged = (one: MemberFacts) => ({ ...one, etag: `e${one.fileId}` })
	return { ...scan, copies: scan.copies.map((copy) => ({ ...copy, members: copy.members.map(tagged), originals: copy.originals.map((picture) => ({ members: picture.members.map(tagged) })) })) }
}

/** A finished tagging of two photos of folder 100. */
export function tagStatus(overrides: Partial<TagStatus> = {}): TagStatus {
	return { runId: 'run1', state: 'done', mode: 'tag', folders: [100], total: 2, done: 2, failedCount: 0, failed: [], unreached: [], ...overrides }
}

/** The tag calls of a server without a tag run, which keeps `log`; every start and ask is refused. */
export function noTagCalls(log: TagRun | null = null, overrides: Partial<TagRunApi> = {}): TagRunApi {
	const unused = async () => Promise.reject(new Error('unused'))
	return { start: unused, remove: unused, retry: unused, run: unused, pause: unused, resume: unused, stop: unused, current: async () => null, dismiss: async () => undefined, latest: async () => log, wait: () => new Promise(() => undefined), ...overrides }
}
