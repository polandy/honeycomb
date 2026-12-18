<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\FolderPair;
use OCA\Honeycomb\Domain\FolderPairs;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCP\IUser;

/** The folder pairs of the user's duplicate groups, with the user's folder kinds (DUPLICATES-008, ADR 0119). */
final class FolderPairFinder {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private DuplicateFinder $duplicates,
		private FolderKindStore $kinds,
	) {
	}

	/**
	 * The pairs of the groups at or below `$path`, of every library root when it is empty.
	 * @return list<FolderPair>
	 * @throws \OCP\DB\Exception
	 */
	public function pairs(IUser $user, string $path): array {
		$library = $this->duplicates->library($user, $path);
		return $library->groups === [] ? [] : FolderPairs::of($library, $this->kinds->overrides($user->getUID()));
	}
}
