<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/**
 * What happened to one file of a copied photo: copied with its copy's id, path and ETag, or why not.
 * @psalm-type Answer = array{fileId: int, name: string, result: string, reason?: string, newFileId?: int, path?: string, replaced?: bool}
 */
final readonly class CopyFileOutcome {
	public const string COPIED = 'copied';
	public const string FAILED = 'failed';
	public const string SKIPPED = 'skipped';
	public const string UNDONE = 'undone';

	public function __construct(
		public int $fileId,
		public string $name,
		public string $result,
		public ?CopyFileReason $reason = null,
		public ?int $newFileId = null,
		public ?string $path = null,
		public ?string $etag = null,
		public bool $replaced = false,
	) {
	}

	/** A copied file. */
	public static function copied(int $fileId, string $name, int $newFileId, string $path, string $etag, bool $replaced): self {
		return new self($fileId, $name, self::COPIED, null, $newFileId, $path, $etag, $replaced);
	}

	/** A file not copied, with its reason; `skipped` without one when the photo was left as a whole. */
	public static function notCopied(int $fileId, string $name, string $result, ?CopyFileReason $reason): self {
		return new self($fileId, $name, $result, $reason);
	}

	/** This copied file after *Undo*: `undone`, or still `copied` with why its copy stayed. */
	public function undone(?CopyFileReason $stayed): self {
		return new self($this->fileId, $this->name, $stayed === null ? self::UNDONE : self::COPIED, $stayed, $this->newFileId, $this->path, $this->etag, $this->replaced);
	}

	/** @return Answer the form of the job's answer */
	public function answer(): array {
		$answer = ['fileId' => $this->fileId, 'name' => $this->name, 'result' => $this->result];
		if ($this->reason !== null) {
			$answer['reason'] = $this->reason->value;
		}
		if ($this->newFileId !== null && $this->path !== null) {
			$answer += ['newFileId' => $this->newFileId, 'path' => $this->path, 'replaced' => $this->replaced];
		}
		return $answer;
	}

	/** @return array<string, mixed> the stored form */
	public function toArray(): array {
		return ['fileId' => $this->fileId, 'name' => $this->name, 'result' => $this->result, 'reason' => $this->reason?->value, 'newFileId' => $this->newFileId, 'path' => $this->path, 'etag' => $this->etag, 'replaced' => $this->replaced];
	}

	/** The stored form read back. */
	public static function fromArray(mixed $row): self {
		$row = is_array($row) ? $row : [];
		$string = static fn (string $key): ?string => is_string($row[$key] ?? null) ? $row[$key] : null;
		$int = static fn (string $key): ?int => is_int($row[$key] ?? null) ? $row[$key] : null;
		$reason = $string('reason');
		return new self(
			$int('fileId') ?? 0,
			$string('name') ?? '',
			$string('result') ?? self::FAILED,
			$reason === null ? null : CopyFileReason::tryFrom($reason),
			$int('newFileId'),
			$string('path'),
			$string('etag'),
			($row['replaced'] ?? false) === true,
		);
	}
}
