<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

/** Reads an open file in chunks, so a download holds one chunk in memory at a time. */
final class FileChunks {
	private const int CHUNK_BYTES = 1_048_576;

	/**
	 * The file's bytes in chunks until its end or a failed read; returns the bytes read.
	 * @param resource $handle
	 * @return \Generator<int, string, mixed, int>
	 */
	public static function read($handle): \Generator {
		$read = 0;
		while (!feof($handle)) {
			$chunk = fread($handle, self::CHUNK_BYTES);
			if ($chunk === false || $chunk === '') {
				break;
			}
			$read += strlen($chunk);
			yield $chunk;
		}
		return $read;
	}
}
