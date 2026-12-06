<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCP\Files\Storage\IStorage;

/** One storage's part of a listed folder set: its root row and how the user sees it (ADR 0080). */
final readonly class CacheSubtree {
	/**
	 * @param string $root the root's path in the file cache of `$storage`
	 * @param string $internal the root's path inside the mounted storage, `''` at a mount root
	 * @param string $at the root's path below the user's files, leading `/`
	 * @param int $permissions the user's permissions on the root folder, or on its folder for a file
	 * @param int $mask the permissions of the mount, which every row below is masked with
	 * @param ?IStorage $acl the storage when it decides permissions path by path
	 */
	public function __construct(
		public int $rootId,
		public int $storage,
		public string $root,
		public string $internal,
		public string $at,
		public int $permissions,
		public int $mask,
		public ?IStorage $acl,
		public bool $own,
		public bool $isFile,
	) {
	}

	/** The path below the user's files of the row at `$path`. */
	public function userPath(string $path): string {
		$below = $this->root === '' ? ($path === '' ? '' : '/' . $path) : substr($path, strlen($this->root));
		$at = $this->at === '/' ? '' : $this->at;
		return $at . $below === '' ? '/' : $at . $below;
	}

	/** The path inside the mounted storage of the row at `$path`. */
	public function internalPath(string $path): string {
		return ltrim($this->internal . ($this->root === '' ? '/' . $path : substr($path, strlen($this->root))), '/');
	}

}
