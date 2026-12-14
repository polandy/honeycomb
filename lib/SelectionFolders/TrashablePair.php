<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A pair the scan holds *Identical* or *Re-encoded*, the classes step 2 trashes; the same rules as `classify()` in `src/selection-folders/copy-class.ts` (SELFOLDERS-002, ADR 0105, 0106). */
final readonly class TrashablePair {
	/**
	 * @param list<FileRow> $copyPhotos the copy's photo files
	 * @param list<FileRow> $originalPhotos the original picture's photo files
	 */
	private function __construct(
		public bool $identical,
		public FileRow $original,
		public array $copyPhotos,
		public array $originalPhotos,
	) {
	}

	/**
	 * The pair as step 2 may trash it; null for any other class, an excluded one and one marked *Not a copy*.
	 * @param array<int, list<FileRow>> $pictures the rows of each picture by picture id
	 */
	public static function of(PairRow $pair, array $pictures): ?self {
		$copyRows = $pictures[$pair->copyId] ?? [];
		$copyPhotos = self::photos($copyRows);
		if ($pair->excluded || $pair->notACopy || $pair->rule === null || $pair->originals === [] || $copyPhotos === []
			|| ($pair->rule !== MatchRule::ContentHash && count($pair->originals) > 1)
			|| array_filter($copyRows, static fn (FileRow $row): bool => $row->unreadable) !== []) {
			return null;
		}
		$originalPhotos = self::firstByPath(array_map(static fn (int $picture): array => self::photos($pictures[$picture] ?? []), $pair->originals));
		$original = self::rendered($originalPhotos);
		if ($original === null) {
			return null;
		}
		$copyRendered = self::rendered($copyPhotos);
		if (array_filter($copyPhotos, static fn (FileRow $row): bool => $row->role === FileRow::RAW) !== []) {
			return self::allMatched($copyPhotos, $originalPhotos) ? new self(true, $original, $copyPhotos, $originalPhotos) : null;
		}
		if ($copyRendered !== null && $copyRendered->contentHash !== null && $copyRendered->contentHash === $original->contentHash) {
			return new self(true, $original, $copyPhotos, $originalPhotos);
		}
		return $pair->pixels === PairRow::PIXELS_EQUAL ? new self(false, $original, $copyPhotos, $originalPhotos) : null;
	}

	/** The copy's rendered photo, the one whose pixel hash a re-encoded pair compares. */
	public function copyRendered(): ?FileRow {
		return self::rendered($this->copyPhotos);
	}

	/**
	 * The photo files, rendered first, then by file id, as `ScanReport` lists the members.
	 * @param list<FileRow> $rows
	 * @return list<FileRow>
	 */
	private static function photos(array $rows): array {
		$photos = array_values(array_filter($rows, static fn (FileRow $row): bool => $row->isPhoto()));
		usort($photos, static fn (FileRow $a, FileRow $b): int => [$a->role === FileRow::RAW, $a->fileId] <=> [$b->role === FileRow::RAW, $b->fileId]);
		return $photos;
	}

	/**
	 * The picture whose first member has the smallest path, the first of equal ones.
	 * @param list<list<FileRow>> $pictures
	 * @return list<FileRow>
	 */
	private static function firstByPath(array $pictures): array {
		$best = $pictures[0] ?? [];
		foreach ($pictures as $picture) {
			if (($picture[0]->path ?? '') < ($best[0]->path ?? '')) {
				$best = $picture;
			}
		}
		return $best;
	}

	/** @param list<FileRow> $photos */
	private static function rendered(array $photos): ?FileRow {
		foreach ($photos as $photo) {
			if ($photo->role !== FileRow::RAW) {
				return $photo;
			}
		}
		return null;
	}

	/**
	 * Whether every copy photo has the bytes of an original photo.
	 * @param list<FileRow> $copy
	 * @param list<FileRow> $original
	 */
	private static function allMatched(array $copy, array $original): bool {
		$hashes = array_filter(array_map(static fn (FileRow $row): ?string => $row->contentHash, $original), static fn (?string $hash): bool => $hash !== null);
		foreach ($copy as $row) {
			if ($row->contentHash === null || !in_array($row->contentHash, $hashes, true)) {
				return false;
			}
		}
		return true;
	}
}
