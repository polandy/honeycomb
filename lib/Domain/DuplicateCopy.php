<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/**
 * One copy of a duplicate group: a picture's photo files and sidecars in one folder, with its lead's hashes (DUPLICATES-002).
 * @psalm-type CopyFile = array{fileId: int, name: string, size: int, etag: string, role: string}
 * @psalm-type ListedCopy = array{lead: int, folder: string, files: non-empty-list<CopyFile>, width: ?int, height: ?int, captureTime: ?int, camera: ?string, export: bool, flag: ?string, keepRaw: bool, rating: ?int, colourLabel: ?string, tags: list<string>, locked: bool, kept: ?string}
 */
final readonly class DuplicateCopy {
	public const string RAW = 'raw';
	public const string RENDERED = 'rendered';
	public const string SIDECAR = 'sidecar';

	/**
	 * @param int $lead the file id of the rendered file, else of the RAW
	 * @param string $folder the folder below the user's files, without a leading slash
	 * @param non-empty-list<CopyFile> $files the lead first
	 * @param ?string $sha256 the lead's current content hash
	 * @param ?string $visualHash the lead's current visual hash of method 1
	 * @param array<int, string> $besides the current content hashes of the photo files beside the lead, by file id
	 */
	public function __construct(
		public int $lead,
		public string $folder,
		public array $files,
		public ?string $sha256 = null,
		public ?string $visualHash = null,
		public CopyFacts $facts = new CopyFacts(),
		public array $besides = [],
	) {
	}

	/**
	 * The copy with `$facts` and the current content hashes of its photo files beside the lead.
	 * @param array<int, string> $besides by file id
	 */
	public function withFacts(CopyFacts $facts, array $besides): self {
		return new self($this->lead, $this->folder, $this->files, $this->sha256, $this->visualHash, $facts, $besides);
	}

	/** Whether every photo file beside `$other`'s lead has a file of equal content here; one without a hash has none. */
	public function holdsBesides(self $other): bool {
		$own = array_filter([$this->sha256, ...$this->besides], is_string(...));
		foreach ($other->photoIds() as $fileId) {
			if ($fileId !== $other->lead && !in_array($other->besides[$fileId] ?? null, $own, true)) {
				return false;
			}
		}
		return true;
	}

	/** Whether one of its files is a RAW. */
	public function hasRaw(): bool {
		return in_array(self::RAW, array_column($this->files, 'role'), true);
	}

	/** The bytes of all its files, sidecars included. */
	public function bytes(): int {
		return array_sum(array_column($this->files, 'size'));
	}

	/**
	 * The file ids of its RAW and rendered files.
	 * @return list<int>
	 */
	public function photoIds(): array {
		return array_values(array_map(static fn (array $file): int => $file['fileId'], array_filter($this->files, static fn (array $file): bool => $file['role'] !== self::SIDECAR)));
	}

	/**
	 * The copy as the listing answers it; `$locked` when its folder belongs to *Selection folders*, `$kept` why it stays whatever is kept.
	 * @return ListedCopy
	 */
	public function listed(bool $export, bool $locked = false, ?KeptReason $kept = null): array {
		return [
			'lead' => $this->lead,
			'folder' => $this->folder,
			'files' => $this->files,
			'width' => $this->facts->width,
			'height' => $this->facts->height,
			'captureTime' => $this->facts->captureTime,
			'camera' => $this->facts->camera,
			'export' => $export,
			'flag' => $this->facts->flag?->value,
			'keepRaw' => $this->facts->keepRaw,
			'rating' => $this->facts->rating,
			'colourLabel' => $this->facts->colourLabel?->value,
			'tags' => $this->facts->tags,
			'locked' => $locked,
			'kept' => $kept?->value,
		];
	}
}
