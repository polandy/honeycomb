<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\CandidateFolders;
use OCP\IUser;

/** Candidates given as paths by folder id; records how often they were listed. */
final class FakeCandidateFolders implements CandidateFolders {
	public int $listed = 0;

	/** @param array<int, string> $paths */
	public function __construct(
		public array $paths = [],
	) {
	}

	#[\Override]
	public function candidates(IUser $user): array {
		return array_map(static fn (int $id, string $path): array => ['folderId' => $id, 'path' => $path, 'name' => basename($path), 'photos' => 1, 'kind' => 'selection'], array_keys($this->paths), array_values($this->paths));
	}

	#[\Override]
	public function paths(IUser $user): array {
		$this->listed++;
		return $this->paths;
	}

	#[\Override]
	public function folder(IUser $user, string $path): array {
		throw new \LogicException('No folder is added here');
	}
}
