<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

use OCP\Files\File;

/** What a download sends: the readable files per picture, and how many it left out (DOWNLOAD-001.4). */
final readonly class DownloadPlan {
	/** @param non-empty-list<non-empty-list<File>> $pictures */
	public function __construct(
		public array $pictures,
		public int $skipped,
	) {
	}

	/** @return non-empty-list<File> the readable files in the order sent */
	public function files(): array {
		return array_merge(...$this->pictures);
	}

	/** The readable files' size in bytes. */
	public function bytes(): int {
		return array_sum(array_map(static fn (File $file): int => (int)$file->getSize(), $this->files()));
	}

	/** @return list<DownloadFile> the files under their unique names in the ZIP */
	public function entries(): array {
		$names = ZipNames::unique(array_map(static fn (array $files): array => array_map(static fn (File $file): string => $file->getName(), $files), $this->pictures));
		return array_map(static fn (File $file, string $name): DownloadFile => new DownloadFile($name, $file), $this->files(), array_merge(...$names));
	}
}
