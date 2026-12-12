<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Domain\HashPhase;
use OCP\Config\IUserConfig;

/** Where the library hashing of a user's root stopped: its phase and the last file id it took, in the user's app config (ADR 0097). */
final class HashCursors {
	private const string KEY_PREFIX = 'hash_cursor_';
	private const string HASH = 'xxh128';
	private const string SEPARATOR = ':';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IUserConfig $config,
	) {
	}

	/** The config key of `$root`, short whatever the root's length. */
	public static function key(string $root): string {
		return self::KEY_PREFIX . hash(self::HASH, $root);
	}

	/**
	 * The phase and the last file id taken; the first phase from the start when none is kept or it cannot be read.
	 * @return array{HashPhase, int}
	 */
	public function get(string $userId, string $root): array {
		$parts = explode(self::SEPARATOR, $this->config->getValueString($userId, Application::APP_ID, self::key($root), ''));
		$phase = HashPhase::tryFrom($parts[0]);
		$after = $parts[1] ?? '';
		if ($phase === null || count($parts) !== 2 || preg_match('/^\d+$/', $after) !== 1) {
			return [HashPhase::Content, 0];
		}
		return [$phase, (int)$after];
	}

	/** Keeps where the run stopped. */
	public function set(string $userId, string $root, HashPhase $phase, int $after): void {
		$this->config->setValueString($userId, Application::APP_ID, self::key($root), $phase->value . self::SEPARATOR . $after);
	}

	/** Forgets the place, so the next run starts from the beginning. */
	public function clear(string $userId, string $root): void {
		$this->config->deleteUserConfig($userId, Application::APP_ID, self::key($root));
	}
}
