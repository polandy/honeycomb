<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** What the gates and the keeper rules know of one copy of a duplicate group; null where nothing says (DUPLICATES-002). */
final readonly class CopyFacts {
	/**
	 * @param list<string> $tags sorted
	 * @param ?string $subSec the EXIF `SubSecTimeOriginal` of the lead, as stored
	 */
	public function __construct(
		public ?int $captureTime = null,
		public ?string $camera = null,
		public ?int $width = null,
		public ?int $height = null,
		public ?string $software = null,
		public ?Flag $flag = null,
		public bool $keepRaw = false,
		public ?int $rating = null,
		public ?ColourLabel $colourLabel = null,
		public array $tags = [],
		public ?string $subSec = null,
	) {
	}

	/**
	 * The facts of a copy from its lead's metadata, the flags of its photo files and the current XMP cache rows of its files.
	 * @param array{captureTime: ?int, camera: ?string, width: ?int, height: ?int, software: ?string, subSec: ?string} $photo
	 * @param list<FileFlag> $flags
	 * @param list<XmpCacheRow> $rows
	 */
	public static function of(array $photo, array $flags, array $rows): self {
		$decided = array_values(array_filter([
			...array_map(static fn (FileFlag $flag): Flag => $flag->flag, $flags),
			...array_map(static fn (XmpCacheRow $row): ?Flag => $row->flag, $rows),
		], static fn (?Flag $flag): bool => $flag !== null));
		$ratings = array_filter(array_map(static fn (XmpCacheRow $row): ?int => $row->rating, $rows), static fn (?int $rating): bool => $rating !== null && $rating >= 0);
		$labels = array_values(array_filter(array_map(static fn (XmpCacheRow $row): ?ColourLabel => $row->colourLabel, $rows)));
		$tags = array_values(array_unique(array_merge(...array_map(static fn (XmpCacheRow $row): array => $row->tags ?? [], $rows))));
		sort($tags, SORT_STRING);
		return new self(
			$photo['captureTime'],
			$photo['camera'],
			$photo['width'],
			$photo['height'],
			$photo['software'],
			self::flagOf($decided),
			in_array(true, [...array_map(static fn (FileFlag $flag): bool => $flag->keepRaw, $flags), ...array_map(static fn (XmpCacheRow $row): bool => $row->keepRaw === true, $rows)], true),
			$ratings === [] ? null : max($ratings),
			$labels[0] ?? null,
			$tags,
			$photo['subSec'],
		);
	}

	/** Pixels, null when the width or height is unknown. */
	public function pixels(): ?int {
		return $this->width !== null && $this->height !== null ? $this->width * $this->height : null;
	}

	/** The long side over the short side, null when a side is unknown or zero. */
	public function aspect(): ?float {
		if ($this->width === null || $this->height === null || $this->width === 0 || $this->height === 0) {
			return null;
		}
		return max($this->width, $this->height) / min($this->width, $this->height);
	}

	/** Whether a pick or a reject is set: a reject or pick wins over unflagged. */
	public function isDecided(): bool {
		return $this->flag === Flag::Picked || $this->flag === Flag::Rejected;
	}

	/** How many of rating, flag, colour label, tags and *Keep RAW* the copy carries (keeper rule 5). */
	public function richness(): int {
		return (int)($this->rating !== null && $this->rating > 0) + (int)$this->isDecided() + (int)($this->colourLabel !== null) + (int)($this->tags !== []) + (int)$this->keepRaw;
	}

	/** @param list<Flag> $flags */
	private static function flagOf(array $flags): ?Flag {
		foreach ([Flag::Rejected, Flag::Picked, Flag::Unflagged] as $flag) {
			if (in_array($flag, $flags, true)) {
				return $flag;
			}
		}
		return null;
	}
}
