<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\UserRowStore;

/** Keeps one server run per user and kind (ADR 0129). */
interface ServerRunStore extends UserRowStore {
	/** The user's run of the kind, null without one. */
	public function load(string $userId, string $kind): ?ServerRun;

	/** Replaces the user's run of its kind. */
	public function save(string $userId, ServerRun $run): void;

	/** Forgets the user's run of the kind. */
	public function forget(string $userId, string $kind): void;

	/** @return list<string> the users whose run of the kind is running */
	public function usersRunning(string $kind): array;
}
