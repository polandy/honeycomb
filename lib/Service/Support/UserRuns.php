<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\IUser;

/** One kind of server run, at most one per user, that a cron job goes on with (ADR 0129). */
interface UserRuns {
	/** @return list<string> the users whose run may have work left */
	public function users(): array;

	/**
	 * Goes on with the user's run for at most `$seconds`; a run another worker holds is left alone.
	 * @return ?array<string, mixed>
	 */
	public function step(IUser $user, int $seconds): ?array;

	/** Forgets the run of a user that no longer exists. */
	public function forget(string $userId): void;
}
