<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\Files\File;

/** SHA-256 of a photo's decoded pixels with its width, height and EXIF orientation, decoded by GD at full size (ADR 0106). */
final readonly class PixelHash {
	/** The largest photo decoded; a larger one gets no pixel hash (SELFOLDERS-002.6). */
	public const int MAX_PIXELS = 60_000_000;

	/** The most memory a photo may take, its file and its decoded pixels together (SELFOLDERS-002.46). */
	public const int MAX_BYTES = 360_000_000;
	/** GD holds 4 bytes a pixel; the rest is what its rows leave unused. */
	private const int BYTES_PER_PIXEL = 5;
	/** GD decodes a PNG into a second buffer of the whole picture. */
	private const int BYTES_PER_PIXEL_BUFFERED = 10;
	/** The bytes of GD's output hashed at a time. */
	private const int OUTPUT_CHUNK = 65_536;

	/** What a hash of the current format starts with; the first one, bare hex, left the orientation out. */
	private const string FORMAT = '2:';
	/** Stored in place of a hash before the photo is decoded; one still there means the process ended meanwhile. */
	public const string TRIED = self::FORMAT . 'tried';

	public function __construct(
		private int $maxPixels = self::MAX_PIXELS,
		private ExifReader $exif = new ExifReader(),
		private MemoryRoom $room = new MemoryRoom(),
		private int $maxBytes = self::MAX_BYTES,
	) {
	}

	/** Whether a stored pixel hash is of the current format; another one is taken again. */
	public static function isCurrent(string $hash): bool {
		return str_starts_with($hash, self::FORMAT);
	}

	/** The pixel hash of the file, which is not even loaded when it alone takes too much memory. */
	public function ofFile(File $file): ?string {
		return $file->getSize() > $this->budget() ? null : $this->of($file->getContent());
	}

	/** The pixel hash; null when the photo is larger than the limit, takes more memory than there is, or GD cannot decode it. */
	public function of(string $bytes): ?string {
		$size = $bytes === '' ? false : @getimagesizefromstring($bytes);
		if ($size === false || $this->maxPixels < $size[0] * $size[1]) {
			return null;
		}
		$perPixel = $size[2] === IMAGETYPE_JPEG ? self::BYTES_PER_PIXEL : self::BYTES_PER_PIXEL_BUFFERED;
		$decoded = $size[0] * $size[1] * $perPixel;
		if ($decoded + strlen($bytes) > $this->maxBytes || $decoded > $this->room->bytes()) {
			return null;
		}
		$image = @imagecreatefromstring($bytes);
		if ($image === false) {
			return null;
		}
		imagepalettetotruecolor($image);
		$context = hash_init('sha256');
		hash_update($context, $this->exif->read($bytes)->orientation . "\n");
		// Hashed as GD writes it: collected first, the output would take the picture's memory twice more.
		ob_start(static function (string $output) use ($context): string {
			hash_update($context, $output);
			return '';
		}, self::OUTPUT_CHUNK);
		try {
			$written = imagegd($image);
		} finally {
			ob_end_flush();
		}
		return $written ? self::FORMAT . base64_encode(hash_final($context, true)) : null;
	}

	private function budget(): int {
		return min($this->maxBytes, $this->room->bytes());
	}
}
