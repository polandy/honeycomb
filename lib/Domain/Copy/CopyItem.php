<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** One photo of a stored copy job: its files, the XMP to write, its result and the files the job created for it (ADR 0111). */
final readonly class CopyItem {
	/**
	 * @param non-empty-list<CopySource> $files
	 * @param list<CopyFileOutcome> $outcomes
	 * @param list<int> $created the file ids the job created for the photo, saved after each
	 */
	public function __construct(
		public int $id,
		public int $jobId,
		public int $position,
		public array $files,
		public ?string $xmp,
		public CopyPhotoResult $result = CopyPhotoResult::Pending,
		public array $outcomes = [],
		public array $created = [],
	) {
	}

	/** The id the answers name the photo by: its first file's. */
	public function pictureId(): int {
		return $this->files[0]->fileId;
	}

	/**
	 * This photo with another result, outcomes and created files.
	 * @param list<CopyFileOutcome> $outcomes
	 * @param list<int> $created
	 */
	public function with(CopyPhotoResult $result, array $outcomes, array $created): self {
		return new self($this->id, $this->jobId, $this->position, $this->files, $this->xmp, $result, $outcomes, $created);
	}

	/** @return array{pictureId: int, result: string, files: list<array<string, mixed>>} the form of the job's answer */
	public function answer(): array {
		return ['pictureId' => $this->pictureId(), 'result' => $this->result->value, 'files' => array_map(static fn (CopyFileOutcome $outcome): array => $outcome->answer(), $this->outcomes)];
	}
}
