<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Xmp;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Store\TagStore;
use OCA\Honeycomb\Domain\Store\XmpCacheStore;
use OCA\Honeycomb\Domain\XmpCacheRow;
use OCA\Honeycomb\Domain\XmpSource;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Support\RetryOnConflict;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Looks up and stores the user's XMP cache, each row only for a file the user reaches as its kind (ADR 0032). */
final class XmpCacheService {
	/** The most file ids one lookup and the most rows one save may carry: a large folder in one call. */
	public const int LIMIT = 60_000;
	/** The most bytes of an edit its column holds. */
	private const int MAX_EDIT_BYTES = 2000;

	public function __construct(
		private XmpCacheStore $store,
		private TagStore $tags,
		private UserPhotos $photos,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * The user's stored rows among `$fileIds`; the client compares their etags.
	 * @param array<array-key, mixed> $fileIds
	 * @return list<XmpCacheRow>
	 * @throws InvalidRequestException for a malformed request or too many file ids
	 */
	public function lookup(IUser $user, array $fileIds): array {
		$fileIds = FileIds::parse($fileIds, self::LIMIT);
		return array_values($this->store->find($user->getUID(), $fileIds));
	}

	/**
	 * Stores the rows in `$items` whose file the user reaches as that kind and adds their tags to the tag list (XMP-006.9), an over-long edit as none (XMP-006.14); returns their file ids in request order.
	 * @param array<array-key, mixed> $items
	 * @return list<int>
	 * @throws InvalidRequestException for a malformed row, a file id given twice or too many rows
	 */
	public function save(IUser $user, array $items): array {
		$rows = array_map(XmpCacheRow::fromRequest(...), FileIds::items($items, self::LIMIT));
		FileIds::eachOnce(array_map(static fn (XmpCacheRow $row): int => $row->fileId, $rows));
		if ($rows === []) {
			return [];
		}
		$reached = array_map($this->withStorableEdit(...), $this->reached($user, $rows));
		if ($reached !== []) {
			RetryOnConflict::run(fn () => $this->store->replace($user->getUID(), $reached));
			RetryOnConflict::run(fn () => $this->tags->addToTagList($user->getUID(), array_merge(...array_map(static fn (XmpCacheRow $row): array => $row->tags ?? [], $reached))));
		}
		return array_map(static fn (XmpCacheRow $row): int => $row->fileId, $reached);
	}

	/** The row, without an edit its column cannot hold; the log names no content. */
	private function withStorableEdit(XmpCacheRow $row): XmpCacheRow {
		$bytes = strlen($row->edit ?? '');
		if ($bytes <= self::MAX_EDIT_BYTES) {
			return $row;
		}
		$this->logger->warning('An edit is too long for the XMP cache; the grid shows the picture without it', ['fileId' => $row->fileId, 'bytes' => $bytes]);
		return $row->withoutEdit();
	}

	/**
	 * The rows the user reaches as their kind, in request order: a sidecar row needs a sidecar, an embedded row a JPEG.
	 * @param list<XmpCacheRow> $rows
	 * @return list<XmpCacheRow>
	 */
	private function reached(IUser $user, array $rows): array {
		$idsOf = static fn (XmpSource $kind): array => array_map(static fn (XmpCacheRow $row): int => $row->fileId, array_values(array_filter($rows, static fn (XmpCacheRow $row): bool => $row->kind === $kind)));
		$reached = array_flip([...$this->photos->sidecars($user, $idsOf(XmpSource::Sidecar)), ...$this->photos->jpegs($user, $idsOf(XmpSource::Embedded))]);
		return array_values(array_filter($rows, static fn (XmpCacheRow $row): bool => isset($reached[$row->fileId])));
	}
}
