<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\AppInfo\Application;
use OCP\IAppConfig;

/** Remembers the URL and Immich account each connection's rows were stored under (IMMICH-003.29). */
final class ImmichConnectionFingerprints {
	private const string KEY_PREFIX = 'immich_fingerprint_';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private IAppConfig $config,
		private ImmichClient $client,
	) {
	}

	/**
	 * The fingerprint of each connection Immich answers for, and the ids of those that differ from a remembered one.
	 * @param list<Connection> $connections
	 * @return array{current: array<string, string>, changed: list<string>}
	 */
	public function check(array $connections): array {
		$current = [];
		$changed = [];
		foreach ($connections as $connection) {
			try {
				$current[$connection->id] = hash('sha256', rtrim($connection->url, '/') . "\n" . $this->client->account($connection)['id']);
			} catch (ImmichException) {
				// ImmichClient has logged it; an Immich that cannot answer proves no change.
				continue;
			}
			$known = $this->config->getValueString(Application::APP_ID, self::KEY_PREFIX . $connection->id, '', lazy: true);
			if ($known !== '' && $known !== $current[$connection->id]) {
				$changed[] = $connection->id;
			}
		}
		return ['current' => $current, 'changed' => $changed];
	}

	/** @param array<string, string> $current fingerprints by connection id */
	public function remember(array $current): void {
		foreach ($current as $id => $fingerprint) {
			$this->config->setValueString(Application::APP_ID, self::KEY_PREFIX . $id, $fingerprint, lazy: true);
		}
	}
}
