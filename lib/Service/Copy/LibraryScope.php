<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\LibraryRootPaths;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\IUser;

/** Whether a copy lands inside the user's library: in a library root, or anywhere with none set (FOLDERS-004, MOVE-006.15). */
final class LibraryScope {
	private const string HOME = '/';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private SettingsService $settings,
	) {
	}

	/** Whether the folder path, with a leading `/`, is a library root or lies in one. */
	public function contains(IUser $user, string $path): bool {
		/** @var mixed $stored */
		$stored = $this->settings->get($user)->libraryRoots ?? [];
		$roots = is_array($stored) ? array_filter($stored, is_string(...)) : [];
		if ($roots === []) {
			return true;
		}
		foreach ($roots as $root) {
			$root = LibraryRootPaths::normalize($root);
			if ($root === self::HOME || LibraryRootPaths::isInside($path, $root)) {
				return true;
			}
		}
		return false;
	}
}
