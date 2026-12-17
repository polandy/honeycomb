<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Reads the head of a photo in one pass: a JPEG's segments up to its image data, any other file's first bytes (ADR 0113). */
final class PhotoHead {
	/** The head read of a RAW or sidecar; Lightroom and cameras write EXIF and XMP near the start. */
	public const int MAX_BYTES = 1_048_576;
	private const string START_OF_IMAGE = "\xFF\xD8";
	private const int MARKER = 0xFF;
	private const int START_OF_SCAN = 0xDA;
	private const int END_OF_IMAGE = 0xD9;
	private const int TEMPORARY = 0x01;
	private const int FIRST_RESTART = 0xD0;
	private const int LAST_RESTART = 0xD7;

	/**
	 * The head bytes of the photo.
	 * @param resource $stream
	 */
	public function read($stream): string {
		$start = (string)stream_get_contents($stream, strlen(self::START_OF_IMAGE));
		if ($start !== self::START_OF_IMAGE) {
			return $start . (string)stream_get_contents($stream, self::MAX_BYTES - strlen($start));
		}
		return $start . self::segments($stream);
	}

	/**
	 * The segments after the start of image, up to the start of scan or wherever the bytes end.
	 * @param resource $stream
	 */
	private static function segments($stream): string {
		$bytes = '';
		while (true) {
			$marker = (string)stream_get_contents($stream, 1);
			if ($marker !== chr(self::MARKER)) {
				return $bytes . $marker;
			}
			do {
				$code = (string)stream_get_contents($stream, 1);
				$marker .= $code;
			} while ($code === chr(self::MARKER));
			if ($code === '' || ord($code) === self::START_OF_SCAN || ord($code) === self::END_OF_IMAGE) {
				return $code === '' ? $bytes . $marker : $bytes;
			}
			$bytes .= $marker;
			if (ord($code) === self::TEMPORARY || (ord($code) >= self::FIRST_RESTART && ord($code) <= self::LAST_RESTART)) {
				continue;
			}
			$length = (string)stream_get_contents($stream, 2);
			$bytes .= $length;
			if (strlen($length) < 2) {
				return $bytes;
			}
			$size = ((ord($length[0]) << 8) | ord($length[1])) - 2;
			$payload = $size > 0 ? (string)stream_get_contents($stream, $size) : '';
			$bytes .= $payload;
			if (strlen($payload) < $size) {
				return $bytes;
			}
		}
	}
}
