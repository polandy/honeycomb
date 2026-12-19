<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\LookalikeScope;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\IUser;

/**
 * The folders of a look-up's scope, read through `OCP\Files`: the photo's own, its siblings and its parent, own storage only (DUPLICATES-009).
 * @psalm-type ScopeFolders = array{parts: array<string, array<int, string>>, unreadable: int}
 */
final class LookalikeFolders {
	private const string OWN_MOUNT = '';
	private const string HIDDEN_PREFIX = '.';

	public function __construct(
		private UserPhotos $photos,
	) {
	}

	/**
	 * The folder ids and paths below the user's files of each scope part asked for, and how many sibling or parent folders the user may not read.
	 * @return ScopeFolders
	 * @throws NotFoundException when a folder vanished while it was read
	 */
	public function of(IUser $user, File $photo, LookalikeScope $scope): array {
		$home = $this->photos->userFolder($user);
		$own = $photo->getParent();
		$parts = [];
		$unreadable = 0;
		if ($scope->own) {
			$parts[LookalikeScope::OWN] = self::own($own) ? [$own->getId() => self::path($home, $own)] : [];
		}
		$isHome = $home->getRelativePath($own->getPath()) === '/';
		$parent = $isHome ? null : $own->getParent();
		$readable = $parent !== null && self::own($parent) && $parent->isReadable();
		if (($scope->parent || $scope->siblings) && $parent !== null && self::own($parent) && !$parent->isReadable()) {
			$unreadable++;
		}
		if ($scope->parent) {
			$parts[LookalikeScope::PARENT] = $readable ? [$parent->getId() => self::path($home, $parent)] : [];
		}
		if ($scope->siblings) {
			$siblings = [];
			foreach ($readable ? $parent->getDirectoryListing() : [] as $node) {
				if (!$node instanceof Folder || $node->getId() === $own->getId() || str_starts_with($node->getName(), self::HIDDEN_PREFIX) || !self::own($node)) {
					continue;
				}
				if ($node->isReadable()) {
					$siblings[$node->getId()] = self::path($home, $node);
				} else {
					$unreadable++;
				}
			}
			$parts[LookalikeScope::SIBLINGS] = $siblings;
		}
		$ordered = [];
		foreach ($scope->words() as $word) {
			$ordered[$word] = $parts[$word] ?? [];
		}
		return ['parts' => $ordered, 'unreadable' => $unreadable];
	}

	/** Whether the folder lies on the user's own storage, not a share or an external storage. */
	private static function own(Folder $folder): bool {
		return $folder->getMountPoint()->getMountType() === self::OWN_MOUNT;
	}

	/** The folder's path below the user's files, without a leading slash, empty for the user folder. */
	private static function path(Folder $home, Folder $folder): string {
		return ltrim($home->getRelativePath($folder->getPath()) ?? '', '/');
	}
}
