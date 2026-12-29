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
	/** GD's output: a header of 11 bytes, then 4 bytes a pixel. */
	private const int OUTPUT_HEADER = 11;
	private const int OUTPUT_PER_PIXEL = 4;
	/** The bytes of GD's output hashed at a time. */
	private const int OUTPUT_CHUNK = 65_536;

	/** What a hash of the current format starts with; bare hex left the orientation out, `2:` did not check that the whole picture arrived. */
	public const string FORMAT = '3:';
	/** Stored in place of a hash before the photo is decoded; one still there means the process ended meanwhile. */
	public const string TRIED = self::FORMAT . 'tried';

	/** @param ?\Closure(string): string $arriving what arrives of a piece of GD's output, null for all of it */
	public function __construct(
		private int $maxPixels = self::MAX_PIXELS,
		private ExifReader $exif = new ExifReader(),
		private MemoryRoom $room = new MemoryRoom(),
		private int $maxBytes = self::MAX_BYTES,
		private ?\Closure $arriving = null,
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

	/**
	 * The pixel hash; null when the photo is larger than the limit, takes more memory than there is, or GD cannot decode it.
	 * @throws \RuntimeException when not exactly the whole picture arrived from GD
	 */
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
		$delivered = 0;
		ob_start(function (string $output) use ($context, &$delivered): string {
			$output = $this->arriving === null ? $output : ($this->arriving)($output);
			hash_update($context, $output);
			$delivered += strlen($output);
			return '';
		}, self::OUTPUT_CHUNK);
		try {
			$written = imagegd($image);
		} finally {
			ob_end_flush();
		}
		// GD writes through a temporary file and answers true even when that had no room; without this, different photos hash alike.
		$whole = self::OUTPUT_HEADER + self::OUTPUT_PER_PIXEL * imagesx($image) * imagesy($image);
		if (!$written || $delivered !== $whole) {
			throw new \RuntimeException("GD delivered $delivered of $whole bytes; the temporary directory may be full");
		}
		return self::FORMAT . base64_encode(hash_final($context, true));
	}

	private function budget(): int {
		return min($this->maxBytes, $this->room->bytes());
	}
}
