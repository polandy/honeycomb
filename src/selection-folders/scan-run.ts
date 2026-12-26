// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JobStatus } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { BreakReason, ScanAsk, Trouble } from './scan-break.ts'
import type { LatestScan, ScanStatus } from './selection-folders-api.ts'

import { computed, ref, shallowRef } from 'vue'
import { BREAK, SCAN_ASK, TROUBLE } from './scan-break.ts'
import { scanJobTitle } from './selection-folders-text.ts'

/** The server calls the scan needs, and the wait between two of them. */
export interface ScanApi {
	readonly start: (folderIds: readonly number[]) => Promise<ScanStatus>
	readonly run: (scanId: string) => Promise<ScanStatus>
	readonly pause: (scanId: string) => Promise<ScanStatus>
	readonly resume: (scanId: string) => Promise<ScanStatus>
	readonly stop: (scanId: string) => Promise<ScanStatus>
	/** The user's run, on or ended and not dismissed. */
	readonly current: () => Promise<ScanStatus | null>
	readonly dismiss: () => Promise<void>
	readonly latest: () => Promise<LatestScan>
	readonly wait: (seconds: number) => Promise<void>
}

/** Where the page's load of the last scan stands. */
export type LoadState = 'loading' | 'ready' | 'failed'
const LOAD_FAILED: LoadState = 'failed'

/** The wait after an answer that brought nothing new: another worker has the scan, or its chunk broke. */
const BUSY_SECONDS = 5
/** The wait between two looks at a paused scan, which another device may resume. */
const PAUSED_SECONDS = 30
/** The requests that fail in a row before the page gives up. */
const MAX_FAILURES = 3

const GOING: readonly JobStatus[] = ['running', 'pausing', 'paused', 'stopping']

/** Whether the photos done or the pass changed between two answers. */
function moved(before: ScanStatus, after: ScanStatus): boolean {
	return before.scanId !== after.scanId || before.pass !== after.pass || before.level !== after.level || JSON.stringify(before.passes) !== JSON.stringify(after.passes)
}

/** The user's scan, which runs on the server: the page moves it on while open, shows it and asks it to pause, resume or stop (SELFOLDERS-002.14 to 002.16, ADR 0129). */
export function useSelectionFolderScan(api: ScanApi, onError: (error: unknown) => void, onUnsent: (kind: ScanAsk) => void) {
	const scan = shallowRef<ScanStatus | null>(null)
	const latest = shallowRef<LatestScan | null>(null)
	const load = ref<LoadState>('loading')
	/** Whether the run has its row in the job list; an ended one until *Dismiss*. */
	const listed = ref(false)
	/** What the user asked for, shown until the server's answer says it. */
	const asked = ref<JobStatus | null>(null)
	const trouble = ref<Trouble | null>(null)
	let busy = false
	/** The start request is on its way, so the scan has no id yet. */
	let starting = false
	/** The id the last start answered, null when it failed. */
	let startedId: Promise<string | null> = Promise.resolve(null)
	let asks = 0
	let reads = 0
	let newest = 0
	let lastAsk: Promise<void> = Promise.resolve()
	let wake: () => void = () => undefined

	const status = computed<'idle' | JobStatus>(() => {
		if (trouble.value !== null) {
			return 'failed'
		}
		return listed.value ? asked.value ?? scan.value?.state ?? 'idle' : 'idle'
	})
	/** Whether the last scan could not be read, so the page shows no scope screen. */
	const loadFailed = computed(() => load.value === LOAD_FAILED)
	/** Why an unfinished scan does not go on, so the page offers *Resume*; null while it runs or once it ended. */
	const broken = computed<BreakReason | null>(() => {
		if (scan.value === null || scan.value.done || isGoing()) {
			return null
		}
		return trouble.value === TROUBLE.LOST ? BREAK.LOST : listed.value && trouble.value === null ? BREAK.FAILED : BREAK.INTERRUPTED
	})
	/** Where the scan stands: the current pass, its photos done and their total. */
	const place = computed(() => {
		const current = scan.value
		if (current === null) {
			return null
		}
		const pass = current.pass === 'done' ? 'match' : current.pass
		return { pass, level: current.level, ...current.passes[pass] }
	})

	/** Whether the run is on, paused included. */
	function isGoing(): boolean {
		return status.value !== 'idle' && GOING.includes(status.value)
	}

	/** Shows what the server says of the run. */
	function take(now: ScanStatus) {
		scan.value = now
		listed.value = true
		trouble.value = null
	}

	/** Reads the last scan with its result; an answer older than one already shown is not shown. */
	async function readLatest(): Promise<LatestScan> {
		const read = ++reads
		const answer = await api.latest()
		if (read > newest) {
			newest = read
			latest.value = answer
		}
		return answer
	}

	/** Whether the result read last is the one of this answer. */
	function hasRead(now: ScanStatus): boolean {
		const read = latest.value?.scan ?? null
		return read !== null && read.state === now.state && !moved(read, now)
	}

	/** Reads the last scan, and takes over a run that is on. */
	async function reload() {
		load.value = 'loading'
		try {
			const answer = await readLatest()
			load.value = 'ready'
			if (busy) {
				return
			}
			scan.value = answer.scan
			if (answer.scan !== null && GOING.includes(answer.scan.state)) {
				take(answer.scan)
				follow().catch(onError)
			}
		} catch (error) {
			load.value = 'failed'
			onError(error)
		}
	}

	/** Refreshes the last scan so finished folders appear while the rest runs; a failed refresh waits for the next one. */
	async function refresh() {
		try {
			await readLatest()
		} catch (error) {
			onError(error)
		}
	}

	/** Waits, but no longer than until the user asks for something. */
	function waitOrAsk(seconds: number): Promise<void> {
		return Promise.race([api.wait(seconds), new Promise<void>((resolve) => {
			wake = resolve
		})])
	}

	/** Moves the run on chunk after chunk until it ends, or watches it while it is paused or another worker has it. */
	async function drive() {
		let failures = 0
		let look = false
		while (scan.value !== null && isGoing()) {
			await lastAsk
			const before = scan.value
			const seen = asks
			const looking = look || scan.value.state === 'paused'
			look = false
			let now: ScanStatus | null
			try {
				now = looking ? await api.current() : await api.run(before.scanId)
			} catch (error) {
				onError(error)
				if (++failures === MAX_FAILURES) {
					asked.value = null
					trouble.value = TROUBLE.LOST
					return
				}
				look = true
				await waitOrAsk(BUSY_SECONDS)
				continue
			}
			if (asks !== seen) {
				// This answer may be older than what the user asked for since, so look again.
				look = true
				continue
			}
			asked.value = null
			if (now === null) {
				listed.value = false
				scan.value = null
				return
			}
			if (!looking || now.state === 'paused') {
				failures = 0
			}
			take(now)
			if (now.finished.length !== before.finished.length && isGoing()) {
				await refresh()
			}
			if (isGoing() && !moved(before, now) && !(looking && now.state === 'running')) {
				await waitOrAsk(now.state === 'paused' ? PAUSED_SECONDS : BUSY_SECONDS)
			}
		}
	}

	/** Goes along with the run to its end, then reads its result; one at a time. */
	async function follow() {
		busy = true
		try {
			await drive()
		} finally {
			busy = false
		}
		if (scan.value === null) {
			await reload()
		} else {
			await refresh()
		}
	}

	/** Shows the run the server has, when the app opens or is shown again; one dismissed elsewhere goes (SELFOLDERS-002.16, 002.41). */
	async function attach() {
		if (busy || trouble.value === TROUBLE.START) {
			return
		}
		const seen = asks
		// A page that showed no scan yet reads the result when the user opens it.
		const shown = scan.value !== null || latest.value !== null
		try {
			const now = await api.current()
			if (busy || asks !== seen) {
				return
			}
			if (now === null) {
				const gone = listed.value || trouble.value !== null
				listed.value = false
				trouble.value = null
				if (gone && latest.value !== null) {
					const { scan: ended } = await readLatest()
					if (!busy && asks === seen) {
						scan.value = ended
					}
				}
				return
			}
			take(now)
			if (isGoing()) {
				await follow()
			} else if (shown && !hasRead(now)) {
				await refresh()
			}
		} catch (error) {
			onError(error)
		}
	}

	/** Starts a scan of the folders; while one runs the page stays with it. */
	async function start(folderIds: readonly number[]) {
		if (busy) {
			return
		}
		busy = true
		starting = true
		const seen = ++asks
		listed.value = true
		trouble.value = null
		asked.value = 'running'
		const started = api.start(folderIds)
		startedId = started.then((now) => now.scanId, () => null)
		try {
			take(await started)
			if (asks === seen) {
				asked.value = null
			}
		} catch (error) {
			asked.value = null
			trouble.value = TROUBLE.START
			onError(error)
			return
		} finally {
			starting = false
			busy = false
		}
		const running = follow()
		await Promise.all([running, refresh()])
	}

	/** Tells that a request of the user did not get through. */
	function unsent(kind: ScanAsk, error: unknown) {
		onError(error)
		onUnsent(kind)
	}

	/** Whether there is a scan to ask something of, one being started too. */
	const canAsk = () => starting || scan.value !== null

	/** Sends what the user asked for after the asks before it, a start too, and wakes the page to look at the outcome. */
	function ask(shown: JobStatus, kind: ScanAsk) {
		const scanNow = scan.value?.scanId ?? null
		const target = starting ? () => startedId : () => scanNow
		asks++
		asked.value = shown
		lastAsk = lastAsk.then(target).then((scanId) => (scanId === null ? undefined : api[kind](scanId))).then(() => undefined, (error: unknown) => unsent(kind, error))
		wake()
	}

	/** Lets a paused scan go on, or one that broke, from the place the server kept. */
	async function resume() {
		if (status.value === 'paused') {
			ask('running', SCAN_ASK.RESUME)
		} else if (broken.value !== null && !busy) {
			busy = true
			try {
				take(await api.resume(scan.value!.scanId))
			} catch (error) {
				unsent(SCAN_ASK.RESUME, error)
				return
			} finally {
				busy = false
			}
			await follow()
		}
	}

	/** Asks for no further chunk until *Resume*. */
	function pause() {
		if (status.value === 'running' && canAsk()) {
			ask('pausing', SCAN_ASK.PAUSE)
		}
	}

	/** Ends the scan after the chunk in flight. */
	function stop() {
		if (isGoing() && status.value !== 'stopping' && canAsk()) {
			ask('stopping', SCAN_ASK.STOP)
		}
	}

	/** Takes the ended run off the job list, on every device. */
	function dismiss() {
		if (status.value !== 'idle' && !isGoing()) {
			asks++
			listed.value = false
			trouble.value = null
			api.dismiss().catch(onError)
		}
	}

	/** The run in the job list, null without one. */
	function row(): JobRow | null {
		const at = place.value
		if (status.value === 'idle' || at === null) {
			return null
		}
		return { title: scanJobTitle(), status: status.value, done: at.done, total: at.total, detail: '', pausable: true, resumable: broken.value !== null }
	}

	const job: Job = { kind: 'selection-folders-scan', row, pause, resume: () => {
		resume().catch(onError)
	}, stop, dismiss }

	return { status, scan, latest, load, loadFailed, broken, place, job, attach, reload, start, resume, pause, stop, dismiss }
}
