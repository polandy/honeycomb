// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Runs the function once the next frame has room for it. */
export type Slot = (run: () => void) => void

/** Renders one after another, those on screen first. */
interface ThumbQueue<Job, Thumb> {
	/** Queues the job; the key's waiting job is only given the new visibility. Resolves with null when it is cancelled. */
	request(key: string, job: Job, visible: boolean): Promise<Thumb | null>
	/** Drops a waiting job; one that renders already goes on. */
	cancel(key: string): void
	/** Resolves once nothing waits and nothing renders. */
	settled(): Promise<void>
}

interface Entry<Job, Thumb> {
	readonly key: string
	readonly job: Job
	readonly done: Promise<Thumb | null>
	readonly resolve: (thumb: Thumb | null) => void
	readonly reject: (error: unknown) => void
	visible: boolean
}

/** A queue that starts one render per slot, the visible jobs first, then the oldest (EDIT-007.14). */
export function createThumbQueue<Job, Thumb>(render: (job: Job) => Promise<Thumb>, slot: Slot): ThumbQueue<Job, Thumb> {
	const waiting = new Map<string, Entry<Job, Thumb>>()
	let running: Entry<Job, Thumb> | null = null
	/** Whether a slot is asked for or in use. */
	let isBusy = false
	let idle: (() => void)[] = []

	/** Asks for a slot while a job waits, else tells that the queue is settled. */
	function next() {
		if (isBusy) {
			return
		}
		if (waiting.size > 0) {
			isBusy = true
			slot(run)
			return
		}
		idle.forEach((resolve) => resolve())
		idle = []
	}

	/** Renders the first job in the slot; every job may have left by now. */
	function run() {
		const jobs = [...waiting.values()]
		const entry = jobs.find(({ visible }) => visible) ?? jobs[0]
		if (entry === undefined) {
			isBusy = false
			next()
			return
		}
		waiting.delete(entry.key)
		running = entry
		render(entry.job).then(entry.resolve, entry.reject).finally(() => {
			running = null
			isBusy = false
			next()
		})
	}

	return {
		request: (key, job, visible) => {
			const known = running?.key === key ? running : waiting.get(key)
			if (known !== undefined) {
				known.visible = visible
				return known.done
			}
			let resolve: Entry<Job, Thumb>['resolve'] = () => undefined
			let reject: Entry<Job, Thumb>['reject'] = () => undefined
			const done = new Promise<Thumb | null>((yes, no) => {
				resolve = yes
				reject = no
			})
			waiting.set(key, { key, job, done, resolve, reject, visible })
			next()
			return done
		},
		cancel: (key) => {
			waiting.get(key)?.resolve(null)
			waiting.delete(key)
		},
		settled: () => (isBusy ? new Promise((resolve) => idle.push(resolve)) : Promise.resolve()),
	}
}
