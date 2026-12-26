<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\Activity\IManager;

/** Names the user a background job works for, so Nextcloud's activity does not record a "remote account" (DELETE-005.56). */
final class ActingUser {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IManager $activity,
	) {
	}

	/**
	 * Runs the work in the user's name and puts the previous actor back, also when it throws.
	 * @template T
	 * @param \Closure(): T $work
	 * @return T
	 */
	public function run(string $userId, \Closure $work): mixed {
		$before = $this->current();
		$this->activity->setCurrentUserId($userId);
		try {
			return $work();
		} finally {
			$this->activity->setCurrentUserId($before);
		}
	}

	private function current(): ?string {
		try {
			return $this->activity->getCurrentUserId();
		} catch (\UnexpectedValueException) {
			// What core throws where nobody is named, as in a job without a session.
			return null;
		}
	}
}
