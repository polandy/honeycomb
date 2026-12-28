<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\ServerRun;
use OCA\Honeycomb\SelectionFolders\ServerRunStore;

/** The runs in memory, as `ServerRunMapper` keeps them. */
final class FakeServerRunStore implements ServerRunStore {
	/** @var array<string, array<string, ServerRun>> by kind and user */
	public array $runs = [];

	#[\Override]
	public function load(string $userId, string $kind): ?ServerRun {
		return $this->runs[$kind][$userId] ?? null;
	}

	#[\Override]
	public function save(string $userId, ServerRun $run): void {
		$this->runs[$run->kind][$userId] = $run;
	}

	#[\Override]
	public function forget(string $userId, string $kind): void {
		unset($this->runs[$kind][$userId]);
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		foreach (array_keys($this->runs) as $kind) {
			unset($this->runs[$kind][$userId]);
		}
	}

	#[\Override]
	public function usersRunning(string $kind): array {
		return array_map(strval(...), array_keys(array_filter($this->runs[$kind] ?? [], static fn (ServerRun $run): bool => $run->state === RunState::Running)));
	}
}
