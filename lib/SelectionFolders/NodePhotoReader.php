<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCP\Files\File;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Reads a file through `OCP\Files`: the head for the keys in one read, the shared content hash, the whole photo for the pixel hash (ADR 0104 to 0106). */
final readonly class NodePhotoReader implements PhotoReader {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserFolderResolver $userFolders,
		private UserPhotos $photos,
		private HashSource $hashes,
		private ContentHashStore $contentHashes,
		private LoggerInterface $logger,
		private PhotoHead $head = new PhotoHead(),
		private ExifReader $exif = new ExifReader(),
		private PixelHash $pixels = new PixelHash(),
	) {
	}

	#[\Override]
	public function read(IUser $user, FileRow $row, bool $hash): FileRow {
		if ($row->isRead() && $hash) {
			return $this->withContentHash($user, $row);
		}
		try {
			$file = $this->file($user, $row);
			$head = $this->head($file);
			if ($row->role === FileRow::SIDECAR) {
				return $row->withRead(DocumentIds::fromPacket($head), null, null);
			}
			$facts = $this->exif->read($head);
			$packet = $facts->xmp;
			$ids = $packet === null ? new DocumentIds() : DocumentIds::fromPacket($packet);
			$read = $row->withRead($ids, $facts->key, null);
		} catch (\Throwable $failure) {
			$this->logger->warning('A file of the selection-folders scan could not be read; it is skipped.', ['fileId' => $row->fileId, 'exception' => $failure]);
			return $row->withRead(new DocumentIds(), null, null, true);
		}
		return $hash ? $this->withContentHash($user, $read) : $read;
	}

	/** The read row with its content hash; one that fails is noted beside the values read. */
	private function withContentHash(IUser $user, FileRow $row): FileRow {
		try {
			return $row->withRead($row->documentIds, $row->exif, $this->contentHash($user, $row));
		} catch (\Throwable $failure) {
			$this->logger->warning('A photo of the selection-folders scan could not be hashed; its other values stay.', ['fileId' => $row->fileId, 'exception' => $failure]);
			return $row->withRead($row->documentIds, $row->exif, null, true);
		}
	}

	#[\Override]
	public function withPixelHash(IUser $user, FileRow $row): FileRow {
		if ($row->isPixelTryOpen()) {
			$this->logger->warning('The process ended while a photo of the selection-folders scan was decoded; it is skipped and its pair stays.', ['fileId' => $row->fileId, 'path' => $row->path]);
			return $row->withPixelHash(null);
		}
		try {
			return $row->withPixelHash($this->pixels->ofFile($this->file($user, $row)));
		} catch (\Throwable $failure) {
			$this->logger->warning('A photo of the selection-folders scan could not be decoded; its pair stays.', ['fileId' => $row->fileId, 'exception' => $failure]);
			return $row->withPixelHash(null);
		}
	}

	private function file(IUser $user, FileRow $row): File {
		$home = $this->userFolders->userFolder($user);
		$file = $row->role === FileRow::SIDECAR ? $this->photos->sidecar($home, $row->fileId) : $this->photos->photo($home, $row->fileId);
		if ($file === null) {
			throw new \RuntimeException("file {$row->fileId} is gone or no photo");
		}
		return $file;
	}

	/** The head of the file in one read (ADR 0113). */
	private function head(File $file): string {
		$stream = $file->fopen('rb');
		if ($stream === false) {
			throw new \RuntimeException('file ' . $file->getId() . ' does not open');
		}
		try {
			return $this->head->read($stream);
		} finally {
			fclose($stream);
		}
	}

	/** The shared store's hash of the current etag, else a new one stored there (ADR 0097). */
	private function contentHash(IUser $user, FileRow $row): string {
		$stored = $this->contentHashes->find([$row->fileId])[$row->fileId] ?? null;
		if ($stored !== null && $stored->etag === $row->etag) {
			return $stored->sha256;
		}
		$hash = $this->hashes->content($user, $row->fileId);
		$this->contentHashes->replace([$hash]);
		return $hash->sha256;
	}
}
