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

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private IUserConfig $config,
	) {
	}

	/** The connection's state, a new one before the first pass. */
	public function get(Connection $connection): ClassificationState {
		return ClassificationState::fromJson($this->config->getValueString($connection->user, Application::APP_ID, self::key($connection)));
	}

	/** Stores the connection's state. */
	public function put(Connection $connection, ClassificationState $state): void {
		$this->config->setValueString($connection->user, Application::APP_ID, self::key($connection), $state->toJson());
	}

	/** The hash keeps any connection id within the key's length. */
	private static function key(Connection $connection): string {
		return self::PREFIX . hash('xxh128', $connection->id);
	}
}
