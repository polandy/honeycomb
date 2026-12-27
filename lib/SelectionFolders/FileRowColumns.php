<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A file row to and from the columns of `honeycomb_selfolders_files`; a row read, or a pixel hash taken, in another format counts as missing (ADR 0117, ADR 0106). */
trait FileRowColumns {
	/** The read format the stored `exif_key` of a read row starts with; a row of another one is read again. */
	private const string READ_FORMAT = '2';
	private const string FIELD = "\x1F";
	private const string LINE = "\n";
	/** Between the `DocumentID`s and the `OriginalDocumentID`s in `document_ids`. */
	private const string ORIGINALS = "\x1E";

	/** What the stored `exif_key` of a row read in the current format starts with. */
	private static function readPrefix(): string {
		return self::READ_FORMAT . self::FIELD;
	}

	/** @return array<string, scalar|null> the columns of the row, its user aside */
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
			'document_ids' => self::documents($row->documentIds),
			'derived_ids' => self::joined($row->documentIds->derived),
			'exif_key' => $row->readEtag === null ? null : self::readPrefix() . ($row->exif?->index() ?? ''),
			'exif_subsec' => $row->exif?->subSec,
			'content_hash' => $row->contentHash,
			'pixel_hash' => $row->pixelHash,
			'pixel_etag' => $row->pixelEtag,
		];
	}

	/** @param array<string, mixed> $row */
	private static function fileRow(array $row): FileRow {
		[$format, $index] = explode(self::FIELD, self::text($row['exif_key']) ?? '', 2) + ['', ''];
		$current = $format === self::READ_FORMAT;
		$pixelHash = self::text($row['pixel_hash']);
		$pixelsCurrent = $pixelHash === null || PixelHash::isCurrent($pixelHash);
		[$documents, $originals] = explode(self::ORIGINALS, self::text($row['document_ids']) ?? '', 2) + ['', ''];
		return new FileRow(
			(int)$row['file_id'],
			(string)$row['kind'],
			(int)$row['picture_id'],
			self::integer($row['folder_id']),
			(string)$row['path'],
			(int)$row['size'],
			(string)$row['etag'],
			(string)$row['role'],
			$current ? self::text($row['read_etag']) : null,
			$current && (bool)$row['unreadable'],
			$current ? new DocumentIds(self::split($documents), self::split($row['derived_ids']), self::split($originals)) : new DocumentIds(),
			$current && $index !== '' ? ExifKey::fromIndex($index, self::text($row['exif_subsec'])) : null,
			$current ? self::text($row['content_hash']) : null,
			$pixelsCurrent ? $pixelHash : null,
			$pixelsCurrent ? self::text($row['pixel_etag']) : null,
		);
	}

	/** The `DocumentID`s, then the `OriginalDocumentID`s after their separator; null for none. */
	private static function documents(DocumentIds $ids): ?string {
		return $ids->original === [] ? self::joined($ids->document) : implode(self::LINE, $ids->document) . self::ORIGINALS . implode(self::LINE, $ids->original);
	}

	/** @param list<string> $ids */
	private static function joined(array $ids): ?string {
		return $ids === [] ? null : implode(self::LINE, $ids);
	}

	/** @return list<string> */
	private static function split(mixed $value): array {
		$text = self::text($value);
		return $text === null ? [] : explode(self::LINE, $text);
	}

	private static function text(mixed $value): ?string {
		return $value === null || $value === '' ? null : (string)$value;
	}

	private static function integer(mixed $value): ?int {
		return $value === null ? null : (int)$value;
	}
}
