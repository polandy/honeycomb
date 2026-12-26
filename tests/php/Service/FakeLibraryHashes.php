<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\Store\LibraryHashes;

/** The joins of the fake file cache with the fake hash stores, counting its reads. */
final class FakeLibraryHashes implements LibraryHashes {
	/** @var int how often a method was asked */
	public int $calls = 0;

	public function __construct(
		private FakeLibraryFiles $files,
		private FakeContentHashStore $contents,
		private FakeVisualHashStore $visuals,
	) {
	}

	#[\Override]
	public function visual(array $folderIds, int $method): iterable {
		$this->calls++;
		$folders = array_flip($folderIds);
		foreach ($this->files->hashable as $file) {
			$hash = $this->visuals->rows[$file['fileId']] ?? null;
			if ($hash !== null && isset($folders[$file['parent']]) && $hash->etag === $file['etag'] && $hash->method === $method) {
				yield ['fileId' => $file['fileId'], 'parent' => $file['parent'], 'hash' => $hash->hash];
			}
		}
	}

	#[\Override]
	public function ofSize(int $size): array {
		$this->calls++;
		return array_column(array_filter($this->files->hashable, static fn (array $file): bool => $file['size'] === $size), 'parent', 'fileId');
	}

	#[\Override]
	public function ofContent(array $sha256s): array {
		$this->calls++;
		return array_column(array_filter($this->files->hashable, function (array $file) use ($sha256s): bool {
			$hash = $this->contents->rows[$file['fileId']] ?? null;
			return $hash !== null && $hash->etag === $file['etag'] && in_array($hash->sha256, $sha256s, true);
		}), 'parent', 'fileId');
	}
}
