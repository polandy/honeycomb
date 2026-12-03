<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Preview;

use OCA\Honeycomb\Domain\UntypedRaw;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\Files\NotPermittedException;
use OCP\IImage;
use OCP\Lock\LockedException;
use OCP\Preview\IProviderV2;

/** Previews a RAW file by the largest JPEG it embeds (ADR 0010). */
final class RawPreviewProvider implements IProviderV2 {
	/** Nextcloud's mime type for camera RAW files, and the one it gives RAW files it does not type. */
	public const string MIME_TYPE_REGEX = '/^(image\/x-dcraw|application\/octet-stream)$/';
	/** Largest file previewed; a bigger one has no preview rather than risking the memory limit. */
	public const int MAX_FILE_BYTES = 512 * 1024 * 1024;
	/** Bytes read from the start of the file, where the embedded JPEGs sit. */
	public const int HEAD_BYTES = 32 * 1024 * 1024;
	private const string RAW = 'image/x-dcraw';

	public function __construct(
		private EmbeddedJpeg $embeddedJpeg,
		private JpegDecoder $decoder,
	) {
	}

	#[\Override]
	public function getMimeType(): string {
		return self::MIME_TYPE_REGEX;
	}

	#[\Override]
	public function isAvailable(FileInfo $file): bool {
		return $file->getSize() > 0 && ($file->getMimetype() === self::RAW || UntypedRaw::isNamed($file->getName()));
	}

	#[\Override]
	public function getThumbnail(File $file, int $maxX, int $maxY): ?IImage {
		if ($file->getSize() > self::MAX_FILE_BYTES) {
			return null;
		}
		try {
			$head = $this->readHead($file);
		} catch (NotPermittedException|LockedException) {
			return null;
		}
		$jpeg = $head === null ? null : $this->embeddedJpeg->largest($head);
		$image = $jpeg === null ? null : $this->decoder->decode($jpeg);
		$image?->scaleDownToFit($maxX, $maxY);
		return $image;
	}

	/** The first HEAD_BYTES of the file, or null when it cannot be opened. */
	private function readHead(File $file): ?string {
		$stream = $file->fopen('r');
		if ($stream === false) {
			return null;
		}
		try {
			$head = stream_get_contents($stream, self::HEAD_BYTES);
		} finally {
			fclose($stream);
		}
		return $head === false ? null : $head;
	}
}
