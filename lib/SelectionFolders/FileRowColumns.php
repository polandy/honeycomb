<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A file row to and from the columns of `honeycomb_selfolders_files`. */
trait FileRowColumns {
	/** @return array<string, mixed> the columns of the row, its user aside */
	private static function fileValues(FileRow $row): array {
		return [
			'file_id' => $row->fileId,
			'kind' => $row->kind,
			'picture_id' => $row->pictureId,
			'folder_id' => $row->folderId,
			'path' => $row->path,
			'size' => $row->size,
			'etag' => $row->etag,
			'role' => $row->role,
			'read_etag' => $row->readEtag,
			'unreadable' => $row->unreadable,
			'document_ids' => self::joined($row->documentIds->own),
			'derived_ids' => self::joined($row->documentIds->derived),
			'exif_key' => $row->exif?->index(),
			'exif_subsec' => $row->exif?->subSec,
			'content_hash' => $row->contentHash,
			'pixel_hash' => $row->pixelHash,
			'pixel_etag' => $row->pixelEtag,
		];
	}

	/** @param array<string, mixed> $row */
	private static function fileRow(array $row): FileRow {
		$index = self::text($row['exif_key']);
		return new FileRow(
			(int)$row['file_id'],
			(string)$row['kind'],
			(int)$row['picture_id'],
			self::integer($row['folder_id']),
			(string)$row['path'],
			(int)$row['size'],
			(string)$row['etag'],
			(string)$row['role'],
			self::text($row['read_etag']),
			(bool)$row['unreadable'],
			new DocumentIds(self::split($row['document_ids']), self::split($row['derived_ids'])),
			$index === null ? null : ExifKey::fromIndex($index, self::text($row['exif_subsec'])),
			self::text($row['content_hash']),
			self::text($row['pixel_hash']),
			self::text($row['pixel_etag']),
		);
	}

	/** @param list<string> $ids */
	private static function joined(array $ids): ?string {
		return $ids === [] ? null : implode("\n", $ids);
	}

	/** @return list<string> */
	private static function split(mixed $value): array {
		$text = self::text($value);
		return $text === null ? [] : explode("\n", $text);
	}

	private static function text(mixed $value): ?string {
		return $value === null || $value === '' ? null : (string)$value;
	}

	private static function integer(mixed $value): ?int {
		return $value === null ? null : (int)$value;
	}
}
