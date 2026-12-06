// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Work a pool runs: where its items come from, how one runs, where results go and whether it stopped. */
export interface PoolWork<Item, Result> {
	/** The next item to run, or undefined while there is none; asked again whenever a run settles. */
	readonly next: () => Item | undefined
	readonly run: (item: Item) => Promise<Result>
	readonly done: (item: Item, result: Result) => void
	readonly failed: (item: Item, error: unknown) => void
	/** Once true, no item is handed out and no late result delivered. */
	readonly cancelled: () => boolean
}

/** Runs the items of `work` with at most `limit` in flight, in any order; settles once none runs and none is left, rejects with the first error a delivery threw (SERIES-003.32). */
export function runPool<Item, Result>(work: PoolWork<Item, Result>, limit: number): Promise<void> {
	const most = Math.max(1, limit)
	return new Promise((resolve, reject) => {
		let inFlight = 0
		let broken: { readonly error: unknown } | undefined

		/** Runs one item and delivers its result or failure, unless cancelled meanwhile. */
		async function settle(item: Item) {
			let result: Result
			try {
				result = await work.run(item)
			} catch (error) {
				if (!work.cancelled()) {
					work.failed(item, error)
				}
				return
			}
			if (!work.cancelled()) {
				work.done(item, result)
			}
		}

		/** Hands out items up to the limit, and finishes once nothing runs. */
		function fill() {
			while (inFlight < most && broken === undefined && !work.cancelled()) {
				const item = work.next()
				if (item === undefined) {
					break
				}
				inFlight += 1
				settle(item).then(release, (error: unknown) => {
					broken ??= { error }
					release()
				})
			}
			if (inFlight === 0) {
				if (broken === undefined) {
					resolve()
				} else {
					reject(broken.error)
				}
			}
		}

		/** Frees the slot of a settled run. */
		function release() {
			inFlight -= 1
			fill()
		}

		fill()
	})
}
