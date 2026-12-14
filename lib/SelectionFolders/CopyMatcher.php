<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Finds the library picture a copy came from: DocumentID, then content hash, then EXIF; the first rule that finds one decides (ADR 0105). */
final class CopyMatcher {
	/** @var array<string, array<int, true>> picture ids by document id */
	private array $documents = [];
	/** @var array<string, array<int, true>> picture ids by content hash */
	private array $hashes = [];
	/** @var array<string, list<array{int, ExifKey}>> picture ids and keys by key index */
	private array $keys = [];

	/** @param iterable<FileRow> $library the library's rows; unread and unreadable ones are no original */
	public function __construct(iterable $library) {
		foreach ($library as $row) {
			if (!$row->isRead() || $row->unreadable) {
				continue;
			}
			foreach ($row->documentIds->own as $id) {
				$this->documents[$id][$row->pictureId] = true;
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
		$ids = $all->all();
		$hashes = [];
		foreach ($photos as $row) {
			if ($row->contentHash !== null) {
				$hashes[] = $row->contentHash;
			}
		}
		$searches = [
			[MatchRule::DocumentId, fn (): array => $this->found($this->documents, $ids)],
			[MatchRule::ContentHash, fn (): array => $this->found($this->hashes, $hashes)],
			[MatchRule::Exif, fn (): array => $this->byKey(self::keyOf($photos))],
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
