<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCA\Honeycomb\Service\Xmp\JpegXmp;
use OCP\Files\File;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Reads a file through `OCP\Files`: the head for the keys, the shared content hash, the whole photo for the pixel hash (ADR 0104 to 0106). */
final readonly class NodePhotoReader implements PhotoReader {
	/** The head read for EXIF and XMP; Lightroom and cameras write both near the start. */
	private const int HEAD_BYTES = 1_048_576;
	/** The largest photo loaded for its pixels; GD refuses more than 60 megapixels anyway. */
	private const int MAX_DECODE_BYTES = 268_435_456;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserFolderResolver $userFolders,
		private UserPhotos $photos,
		private HashSource $hashes,
		private ContentHashStore $contentHashes,
		private LoggerInterface $logger,
		private JpegXmp $jpegXmp,
		private ExifReader $exif = new ExifReader(),
		private PixelHash $pixels = new PixelHash(),
	) {
	}

	#[\Override]
	public function read(IUser $user, FileRow $row, bool $hash): FileRow {
		try {
			$file = $this->file($user, $row);
			$head = $this->head($file);
			if ($row->role === FileRow::SIDECAR) {
				return $row->withRead(DocumentIds::fromPacket($head), null, null);
			}
			$facts = $this->exif->read($head);
			$packet = $facts->xmp ?? $this->embeddedXmp($file);
			$ids = $packet === null ? new DocumentIds() : DocumentIds::fromPacket($packet);
			return $row->withRead($ids, $facts->key, $hash ? $this->contentHash($user, $row) : null);
		} catch (\Throwable $failure) {
			$this->logger->warning('A file of the selection-folders scan could not be read; it is skipped.', ['fileId' => $row->fileId, 'exception' => $failure]);
			return $row->withRead(new DocumentIds(), null, null, true);
		}
	}

	#[\Override]
	public function withPixelHash(IUser $user, FileRow $row): FileRow {
		try {
			$file = $this->file($user, $row);
			return $row->withPixelHash($file->getSize() > self::MAX_DECODE_BYTES ? null : $this->pixels->of($file->getContent()));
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

	private function head(File $file): string {
		$stream = $file->fopen('rb');
		if ($stream === false) {
			throw new \RuntimeException('file ' . $file->getId() . ' does not open');
		}
		$head = (string)stream_get_contents($stream, self::HEAD_BYTES);
		fclose($stream);
		return $head;
	}

	/** The standard XMP packet a JPEG embeds, through the shared XMP reader. */
	private function embeddedXmp(File $file): ?string {
		$stream = $file->fopen('rb');
		if ($stream === false) {
			throw new \RuntimeException('file ' . $file->getId() . ' does not open');
		}
		$packet = $this->jpegXmp->packet($stream);
		fclose($stream);
		return $packet;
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
