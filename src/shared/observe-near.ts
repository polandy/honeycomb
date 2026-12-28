// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Calls `onNear` while `target` is within one screen below the view of `root`; returns the stop function. */
export type ObserveNear = (target: Element, root: Element | null, onNear: () => void) => () => void

const ONE_SCREEN_BELOW = '0px 0px 100% 0px'

/** Observes the target with an IntersectionObserver, again after each call so rows added meanwhile count. */
export const observeNearEnd: ObserveNear = (target, root, onNear) => {
	const observer = new IntersectionObserver((entries) => {
		if (entries.some((entry) => entry.isIntersecting)) {
			onNear()
			observer.unobserve(target)
			observer.observe(target)
		}
	}, { root, rootMargin: ONE_SCREEN_BELOW })
	observer.observe(target)
	return () => observer.disconnect()
}

/** Calls `onNear` the first time `target` is near and observes no longer, for a target that stays where it is. */
export const observeNearOnce: ObserveNear = (target, root, onNear) => {
	const observer = new IntersectionObserver((entries) => {
		if (entries.some((entry) => entry.isIntersecting)) {
			observer.disconnect()
			onNear()
		}
	}, { root, rootMargin: ONE_SCREEN_BELOW })
	observer.observe(target)
	return () => observer.disconnect()
}
