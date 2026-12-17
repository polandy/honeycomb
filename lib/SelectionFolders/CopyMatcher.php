<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Finds the library picture a copy came from: DocumentID tier by tier, then content hash, then EXIF with its visual tie-break; the first that finds one decides (ADR 0105, 0117). */
final class CopyMatcher {
	/** @var array<string, array<int, true>> picture ids by `DocumentID` */
	private array $documents = [];
	/** @var array<string, array<int, true>> picture ids by `OriginalDocumentID` */
	private array $originals = [];
	/** @var array<string, array<int, true>> picture ids by content hash */
	private array $hashes = [];
	/** @var array<string, list<array{int, ExifKey}>> picture ids and keys by key index */
	private array $keys = [];
	/** @var array<int, list<FileRow>> the photo rows of each picture */
	private array $photos = [];

	/**
	 * @param iterable<FileRow> $library the library's rows; unread and unreadable ones are no original
	 * @param ?StoredVisualHashes $visual the tie-break's hashes; without them several EXIF candidates stay ambiguous
	 */
	public function __construct(
		iterable $library,
		private readonly ?StoredVisualHashes $visual = null,
	) {
		foreach ($library as $row) {
			if (!$row->isRead() || $row->unreadable) {
				continue;
			}
			foreach ($row->documentIds->document as $id) {
				$this->documents[$id][$row->pictureId] = true;
			}
			foreach ($row->documentIds->original as $id) {
				$this->originals[$id][$row->pictureId] = true;
			}
			if ($row->isPhoto()) {
				$this->photos[$row->pictureId][] = $row;
			}
			if ($row->isPhoto() && $row->contentHash !== null) {
				$this->hashes[$row->contentHash][$row->pictureId] = true;
			}
			if ($row->isPhoto() && $row->exif !== null) {
				$this->keys[$row->exif->index()][] = [$row->pictureId, $row->exif];
			}
		}
	}

	/** @param list<FileRow> $copy the rows of one copy picture: members and sidecars */
	public function match(array $copy): MatchResult {
		$photos = array_values(array_filter($copy, static fn (FileRow $row): bool => $row->isPhoto()));
		$all = new DocumentIds();
		foreach ($copy as $row) {
			$all = $all->with($row->documentIds);
		}
		$hashes = [];
		foreach ($photos as $row) {
			if ($row->contentHash !== null) {
				$hashes[] = $row->contentHash;
			}
		}
		$searches = [
			[MatchRule::DocumentId, fn (): array => $this->found($this->documents, $all->derived)],
			[MatchRule::DocumentId, fn (): array => $this->found($this->documents, $all->document)],
			[MatchRule::DocumentId, fn (): array => $this->found($this->documents, $all->original)],
			[MatchRule::DocumentId, fn (): array => $this->found($this->originals, $all->all())],
			[MatchRule::ContentHash, fn (): array => $this->found($this->hashes, $hashes)],
			[MatchRule::Exif, fn (): array => $this->tieBroken($photos, $this->byKey(self::keyOf($photos)))],
		];
		foreach ($searches as [$rule, $search]) {
			$pictures = $search();
			if ($pictures !== []) {
				return new MatchResult($rule, $pictures);
			}
		}
		return new MatchResult(null, []);
	}

	/**
	 * @param array<string, array<int, true>> $index
	 * @param list<string> $values
	 * @return list<int>
	 */
	private function found(array $index, array $values): array {
		$pictures = [];
		foreach ($values as $value) {
			$pictures += $index[$value] ?? [];
		}
		$found = array_keys($pictures);
		sort($found);
		return $found;
	}

	/** @return list<int> */
	private function byKey(?ExifKey $key): array {
		$pictures = [];
		if ($key === null) {
			return [];
		}
		foreach ($this->keys[$key->index()] ?? [] as [$picture, $other]) {
			if ($key->matches($other)) {
				$pictures[$picture] = true;
			}
		}
		$found = array_keys($pictures);
		sort($found);
		return $found;
	}

	/**
	 * The one candidate the visual hashes set clearly apart, else all of them (SELFOLDERS-002.27).
	 * @param list<FileRow> $photos the copy's photo rows
	 * @param list<int> $candidates
	 * @return list<int>
	 */
	private function tieBroken(array $photos, array $candidates): array {
		if (count($candidates) < 2 || $this->visual === null) {
			return $candidates;
		}
		$faces = [];
		foreach ($candidates as $picture) {
			$faces[$picture] = self::face($this->photos[$picture] ?? []);
		}
		$copy = self::face($photos);
		$hashes = $this->visual->of(array_values(array_filter([$copy, ...array_values($faces)], static fn (?FileRow $row): bool => $row !== null)));
		$hashOf = static fn (?FileRow $row): ?string => $row === null ? null : $hashes[$row->fileId] ?? null;
		$picked = VisualTieBreak::pick($hashOf($copy), array_map($hashOf, $faces));
		return $picked === null ? $candidates : [$picked];
	}

	/**
	 * The member whose visual hash stands for the picture: the rendered one, else the RAW (ADR 0097).
	 * @param list<FileRow> $photos
	 */
	private static function face(array $photos): ?FileRow {
		$faces = [];
		foreach ($photos as $row) {
			$faces[$row->role === FileRow::RENDERED ? 0 : 1] ??= $row;
		}
		return $faces[0] ?? $faces[1] ?? null;
	}

	/**
	 * The rendered member's key, else the first member's that has one.
	 * @param list<FileRow> $photos
	 */
	private static function keyOf(array $photos): ?ExifKey {
		$keys = [];
		foreach ($photos as $row) {
			if ($row->exif !== null) {
				$keys[$row->role === FileRow::RENDERED ? 0 : 1] ??= $row->exif;
			}
		}
		return $keys[0] ?? $keys[1] ?? null;
	}
}
