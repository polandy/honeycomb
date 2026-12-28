// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JobStatus } from '../shared/feedback.ts'
import type { Job } from '../shared/jobs.ts'
import type { BreakReason, RunAsk, Trouble } from './scan-break.ts'

import { computed, ref, shallowRef } from 'vue'
import { JOB_STATUS } from '../shared/feedback.ts'
import { BREAK, RUN_ASK, TROUBLE } from './scan-break.ts'
import { IDLE } from './tag-actions.ts'

/** The server calls that move a run on and steer it, and the wait between two of them. */
export interface ServerRunApi<Run> {
	readonly run: (id: string) => Promise<Run>
	readonly pause: (id: string) => Promise<Run>
	readonly resume: (id: string) => Promise<Run>
	readonly stop: (id: string) => Promise<Run>
	/** The user's run, on or ended and not dismissed. */
	readonly current: () => Promise<Run | null>
	readonly dismiss: () => Promise<void>
	readonly wait: (seconds: number) => Promise<void>
}

/** What tells one kind of run from another, and what the page does as it goes on. */
export interface ServerRunKind<Run> {
	readonly idOf: (run: Run) => string
	/** Whether the run has work left, so one that is not on can be resumed. */
	readonly isUnfinished: (run: Run) => boolean
	/** Whether the later answer brought anything new. */
	readonly moved: (before: Run, after: Run) => boolean
	/** After an answer of a run that goes on. */
	readonly progressed: (before: Run, now: Run) => Promise<void>
	/** After the run the page went along with ended, was lost, or went away (null). */
	readonly ended: (run: Run | null) => Promise<void>
	/** After the page found an ended run; `before` is the one it showed. */
	readonly found: (run: Run, before: Run | null) => Promise<void>
	/** After the run the page showed was dismissed elsewhere; answers what to show instead. */
	readonly gone: () => Promise<Run | null>
}

/** The wait after an answer that brought nothing new: another worker has the run, or its chunk broke. */
const BUSY_SECONDS = 5
/** The wait between two looks at a paused run, which another device may resume. */
const PAUSED_SECONDS = 30
/** The requests that fail in a row before the page gives up. */
const MAX_FAILURES = 3

const GOING: readonly JobStatus[] = ['running', 'pausing', 'paused', 'stopping']

/** A run that works on the server: the page moves it on while open, shows it and asks it to pause, resume or stop (ADR 0133). */
export function useServerRun<Run extends { readonly state: JobStatus }>(api: ServerRunApi<Run>, kind: ServerRunKind<Run>, onError: (error: unknown) => void, onUnsent: (ask: RunAsk, error: unknown) => void) {
	const current = shallowRef<Run | null>(null)
	/** Whether the run has its row in the job list; an ended one until *Dismiss*. */
	const listed = ref(false)
	/** What the user asked for, shown until the server's answer says it. */
	const asked = ref<JobStatus | null>(null)
	const trouble = ref<Trouble | null>(null)
	let busy = false
	/** The start request is on its way, so the run has no id yet. */
	let starting = false
	/** The id the last start answered, null when it failed. */
	let startedId: Promise<string | null> = Promise.resolve(null)
	let asks = 0
	let lastAsk: Promise<void> = Promise.resolve()
	let wake: () => void = () => undefined

	const status = computed<typeof IDLE | JobStatus>(() => {
		if (trouble.value !== null) {
			return JOB_STATUS.FAILED
		}
		return listed.value ? asked.value ?? current.value?.state ?? IDLE : IDLE
	})
	/** Why an unfinished run does not go on, so the page offers *Resume*; null while it runs or once it ended. */
	const broken = computed<BreakReason | null>(() => {
		if (current.value === null || !kind.isUnfinished(current.value) || isGoing()) {
			return null
		}
		return trouble.value === TROUBLE.LOST ? BREAK.LOST : listed.value && trouble.value === null ? BREAK.FAILED : BREAK.INTERRUPTED
	})

	/** Whether the run is on, paused included. */
	function isGoing(): boolean {
		return status.value !== IDLE && GOING.includes(status.value)
	}

	/** Shows what the server says of the run. */
	function take(now: Run) {
		current.value = now
		listed.value = true
		trouble.value = null
	}

	/** Shows the run read from elsewhere and goes along with one that is on, unless the page is at one already. */
	function show(run: Run | null) {
		if (busy) {
			return
		}
		current.value = run
		if (run !== null && GOING.includes(run.state)) {
			take(run)
			follow().catch(onError)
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
		while (current.value !== null && isGoing()) {
			await lastAsk
			const before = current.value
			const seen = asks
			const looking = look || before.state === JOB_STATUS.PAUSED
			look = false
			let now: Run | null
			try {
				now = looking ? await api.current() : await api.run(kind.idOf(before))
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
				current.value = null
				return
			}
			if (!looking || now.state === JOB_STATUS.PAUSED) {
				failures = 0
			}
			take(now)
			if (isGoing()) {
				await kind.progressed(before, now)
			}
			if (isGoing() && !kind.moved(before, now) && !(looking && now.state === JOB_STATUS.RUNNING)) {
				await waitOrAsk(now.state === JOB_STATUS.PAUSED ? PAUSED_SECONDS : BUSY_SECONDS)
			}
		}
	}

	/** Goes along with the run to its end; one at a time. */
	async function follow() {
		busy = true
		try {
			await drive()
		} finally {
			busy = false
		}
		await kind.ended(current.value)
	}

	/** Shows the run the server has, when the app opens or is shown again; one dismissed elsewhere goes. */
	async function attach() {
		if (busy || trouble.value === TROUBLE.START) {
			return
		}
		const seen = asks
		const before = current.value
		try {
			const now = await api.current()
			if (busy || asks !== seen) {
				return
			}
			if (now === null) {
				const wasShown = listed.value || trouble.value !== null
				listed.value = false
				trouble.value = null
				if (wasShown) {
					const instead = await kind.gone()
					if (!busy && asks === seen) {
						current.value = instead
					}
				}
				return
			}
			take(now)
			if (isGoing()) {
				await follow()
			} else {
				await kind.found(now, before)
			}
		} catch (error) {
			onError(error)
		}
	}

	/** Sends a start and goes along with the run it answers to its end; `begun` runs once it is on. Does nothing while the page is at one; a start that fails shows as failed, unless `refused` told the user why; it answers false then. */
	async function start(send: () => Promise<Run>, begun: () => Promise<void> = async () => undefined, refused: (error: unknown) => boolean = () => false): Promise<boolean> {
		if (busy) {
			return true
		}
		const before = { listed: listed.value, trouble: trouble.value }
		busy = true
		starting = true
		const seen = ++asks
		listed.value = true
		trouble.value = null
		asked.value = JOB_STATUS.RUNNING
		const started = send()
		startedId = started.then(kind.idOf, () => null)
		try {
			take(await started)
			if (asks === seen) {
				asked.value = null
			}
		} catch (error) {
			asked.value = null
			trouble.value = TROUBLE.START
			onError(error)
			const told = refused(error)
			if (told) {
				listed.value = before.listed
				trouble.value = before.trouble
			}
			return !told
		} finally {
			starting = false
			busy = false
		}
		const running = follow()
		await Promise.all([running, begun()])
		return true
	}

	/** Tells that a request of the user did not get through. */
	function unsent(ask: RunAsk, error: unknown) {
		onError(error)
		onUnsent(ask, error)
	}

	/** Whether there is a run to ask something of, one being started too. */
	const canAsk = () => starting || current.value !== null

	/** Sends what the user asked for after the asks before it, a start too, and wakes the page to look at the outcome. */
	function ask(shown: JobStatus, what: RunAsk) {
		const idNow = current.value === null ? null : kind.idOf(current.value)
		const target = starting ? () => startedId : () => idNow
		asks++
		asked.value = shown
		lastAsk = lastAsk.then(target).then((id) => (id === null ? undefined : api[what](id))).then(() => undefined, (error: unknown) => unsent(what, error))
		wake()
	}

	/** Lets a paused run go on, or one that broke, from the place the server kept. */
	async function resume() {
		if (status.value === JOB_STATUS.PAUSED) {
			ask(JOB_STATUS.RUNNING, RUN_ASK.RESUME)
		} else if (broken.value !== null && !busy) {
			busy = true
			try {
				take(await api.resume(kind.idOf(current.value!)))
			} catch (error) {
				unsent(RUN_ASK.RESUME, error)
				return
			} finally {
				busy = false
			}
			await follow()
		}
	}

	/** Asks for no further chunk until *Resume*. */
	function pause() {
		if (status.value === JOB_STATUS.RUNNING && canAsk()) {
			ask(JOB_STATUS.PAUSING, RUN_ASK.PAUSE)
		}
	}

	/** Ends the run after the chunk in flight. */
	function stop() {
		if (isGoing() && status.value !== JOB_STATUS.STOPPING && canAsk()) {
			ask(JOB_STATUS.STOPPING, RUN_ASK.STOP)
		}
	}

	/** Takes the ended run off the job list, on every device. */
	function dismiss() {
		if (status.value !== IDLE && !isGoing()) {
			asks++
			listed.value = false
			trouble.value = null
			api.dismiss().catch(onError)
		}
	}

	/** What the job list asks of the run. */
	const steer: Pick<Job, 'pause' | 'resume' | 'stop' | 'dismiss'> = { pause, resume: () => {
		resume().catch(onError)
	}, stop, dismiss }

	return { current, status, broken, trouble, steer, show, attach, start, resume, pause, stop, dismiss }
}
