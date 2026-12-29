<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\AppInfo\Application;
use OCP\Config\IUserConfig;

/** Keeps each connection's classification state in its user's app config, as the hash runs do (ADR 0077, ADR 0098). */
final readonly class ClassificationStates {
	private const string PREFIX = 'immich_kinds_';
	private const string LEASE_PREFIX = 'immich_kinds_lease_';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private IUserConfig $config,
	) {
	}

	/** The connection's state, a new one before the first pass. */
	public function get(Connection $connection): ClassificationState {
		return ClassificationState::fromJson($this->read($connection, self::PREFIX));
	}

	/** Until when a run holds the connection, in seconds; 0 without one. */
	public function leasedUntil(Connection $connection): int {
		return (int)$this->read($connection, self::LEASE_PREFIX);
	}

	/** Holds the connection for a run until the time, 0 to let it go. */
	public function lease(Connection $connection, int $until): void {
		$this->config->setValueString($connection->user, Application::APP_ID, self::key($connection, self::LEASE_PREFIX), (string)$until);
	}

	/** Stores the connection's state. */
	public function put(Connection $connection, ClassificationState $state): void {
		$this->config->setValueString($connection->user, Application::APP_ID, self::key($connection, self::PREFIX), $state->toJson());
	}

	/** Forgets the connection's state of every user, so one it is given back to starts over. */
	public function forget(Connection $connection): void {
		$this->config->deleteKey(Application::APP_ID, self::key($connection, self::PREFIX));
	}

	/** Read anew, as another cron process may have written it since this one filled its cache. */
	private function read(Connection $connection, string $prefix): string {
		$this->config->clearCache($connection->user);
		return $this->config->getValueString($connection->user, Application::APP_ID, self::key($connection, $prefix));
	}

	/** The hash keeps any connection id within the key's length. */
	private static function key(Connection $connection, string $prefix): string {
		return $prefix . hash('xxh128', $connection->id);
	}
}
