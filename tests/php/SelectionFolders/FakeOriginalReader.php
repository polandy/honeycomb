<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\FileNow;
use OCA\Honeycomb\SelectionFolders\OriginalReader;
use OCP\IUser;

/** The user's files as they are now, in memory, recording each hash it computes. */
final class FakeOriginalReader implements OriginalReader {
	/** @var array<int, FileNow> */
	public array $files = [];
	/** @var array<int, string> the content hash of the bytes now, by file id */
	public array $hashes = [];
	/** @var array<int, string> the pixel hash of the bytes now, by file id */
	public array $pixels = [];
	/** @var array<int, list<string>> the tags the picture's sidecars hold now, by photo file id */
	public array $tags = [];
	/** @var list<int> the file ids whose content hash was computed, in order */
	public array $hashed = [];
	/** @var list<int> the file ids whose pixel hash was computed, in order */
	public array $decoded = [];
	/** @var (\Closure(int): void)|null what happens right before a pixel hash is computed, given the file id */
	public ?\Closure $beforePixelHash = null;

	#[\Override]
	public function current(IUser $user, int $fileId): ?FileNow {
		return $this->files[$fileId] ?? null;
	}

	#[\Override]
	public function contentHash(IUser $user, int $fileId): ?string {
		$this->hashed[] = $fileId;
		return $this->hashes[$fileId] ?? null;
	}

	#[\Override]
	public function pixelHash(IUser $user, int $fileId): ?string {
		$this->decoded[] = $fileId;
		if ($this->beforePixelHash !== null) {
			($this->beforePixelHash)($fileId);
		}
		return $this->pixels[$fileId] ?? null;
	}

	#[\Override]
	public function tags(IUser $user, int $fileId): array {
		return $this->tags[$fileId] ?? [];
	}
}
