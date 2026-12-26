<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCP\IUser;

/** The folders the scope screen offers (SELFOLDERS-001.2, 001.3). */
interface CandidateFolders {
	/** @return list<array{folderId: int, path: string, name: string, photos: int, kind: ?string}> */
	public function candidates(IUser $user): array;

	/** @return array<int, string> the path of each candidate by folder id, in path order, without counting its photos */
	public function paths(IUser $user): array;

	/**
	 * @return array{folderId: int, path: string, name: string, photos: int, kind: ?string}
	 * @throws InvalidRequestException with `bad-path` for a path that is no folder of the user
	 */
	public function folder(IUser $user, string $path): array;
}
