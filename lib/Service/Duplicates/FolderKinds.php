<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderKindDetector;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RelativePath;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCP\Files\Folder;
use OCP\IUser;

/** A user's folder-kind overrides, read and written by path (DUPLICATES-008, ADR 0120). */
final class FolderKinds {
	public function __construct(
		private FolderKindStore $store,
		private UserFolderResolver $folders,
		private LibraryRootsGuard $roots,
	) {
	}

	/**
	 * The user's overrides whose folder still exists, ordered by path.
	 * @return list<array{folderId: int, path: string, kind: string, detected: string}>
	 * @throws \OCP\DB\Exception
	 */
	public function overrides(IUser $user): array {
		$home = $this->folders->userFolder($user);
		$found = [];
		foreach ($this->store->overrides($user->getUID()) as $folderId => $kind) {
			$node = $home->getFirstNodeById($folderId);
			$path = $node instanceof Folder ? $home->getRelativePath($node->getPath()) : null;
			if ($path !== null && $path !== '/') {
				$relative = ltrim($path, '/');
				$found[] = ['folderId' => $folderId, 'path' => $relative, 'kind' => $kind->value, 'detected' => FolderKindDetector::detect($relative)->value];
			}
		}
		usort($found, static fn (array $a, array $b): int => strcmp($a['path'], $b['path']));
		return $found;
	}

	/**
	 * Sets the kind of the folder at `$path`, or removes its override for `null`.
	 * @return array{folderId: int, path: string, kind: string, detected: string, overridden: bool}
	 * @throws InvalidRequestException with `bad-path` outside the library roots, `bad-value` for an unknown kind
	 * @throws FolderNotFoundException when no folder is at the path
	 * @throws FolderNotReadableException when the user may not read it
	 * @throws \OCP\DB\Exception
	 */
	public function put(IUser $user, mixed $path, mixed $kind): array {
		$relative = RelativePath::fromRequest($path);
		$this->roots->ensureInside($user, $relative->absolute());
		$override = $kind === null ? null : (is_string($kind) ? FolderKind::tryFrom($kind) : null);
		if ($kind !== null && $override === null) {
			throw InvalidRequestException::because(Reason::BadValue, 'kind must be one of the folder kinds or null');
		}
		$folder = $this->folders->folder($user, $relative->absolute());
		$detected = FolderKindDetector::detect($relative->value);
		if ($override === null) {
			$this->store->remove($user->getUID(), $folder->getId());
		} else {
			$this->store->set($user->getUID(), $folder->getId(), $override);
		}
		return ['folderId' => $folder->getId(), 'path' => $relative->value, 'kind' => ($override ?? $detected)->value, 'detected' => $detected->value, 'overridden' => $override !== null];
	}
}
