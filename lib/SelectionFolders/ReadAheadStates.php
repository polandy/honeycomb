<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\AppInfo\Application;
use OCP\Config\IUserConfig;

/** Keeps each user's reading-ahead state in their app config, as the hash runs do (ADR 0098, 0131). */
final readonly class ReadAheadStates {
	private const string KEY = 'selection_read_ahead';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IUserConfig $config,
	) {
	}

	/** The user's state, null before the first run. */
	public function get(string $userId): ?ReadAheadState {
		return ReadAheadState::fromJson($this->config->getValueString($userId, Application::APP_ID, self::KEY));
	}

	/** Stores the user's state. */
	public function put(string $userId, ReadAheadState $state): void {
		$this->config->setValueString($userId, Application::APP_ID, self::KEY, $state->toJson());
	}
}
