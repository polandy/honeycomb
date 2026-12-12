<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Domain\HashRunState;
use OCP\Config\IUserConfig;

/** Keeps the server hash run state of each folder in the user's app config, one value per folder (ADR 0098). */
final class HashRunStates {
	private const string PREFIX = 'hash_run_';

	public function __construct(
		private IUserConfig $config,
	) {
	}

	/** The stored state of `$path`, or null when none or a malformed one is stored. */
	public function get(string $userId, string $path): ?HashRunState {
		$state = HashRunState::fromJson($this->config->getValueString($userId, Application::APP_ID, self::key($path)));
		return $state?->path === $path ? $state : null;
	}

	/**
	 * Every stored state of the user, sorted by path.
	 * @return list<HashRunState>
	 */
	public function all(string $userId): array {
		$states = [];
		foreach ($this->config->getValues($userId, Application::APP_ID, self::PREFIX) as $value) {
			$state = is_string($value) ? HashRunState::fromJson($value) : null;
			if ($state !== null) {
				$states[] = $state;
			}
		}
		usort($states, static fn (HashRunState $a, HashRunState $b): int => strcmp($a->path, $b->path));
		return $states;
	}

	/** Stores `$state` in place of its folder's. */
	public function put(string $userId, HashRunState $state): void {
		$this->config->setValueString($userId, Application::APP_ID, self::key($state->path), $state->toJson());
	}

	/** The key of a folder's state; the hash keeps any path within the key's length. */
	private static function key(string $path): string {
		return self::PREFIX . hash('xxh128', $path);
	}
}
