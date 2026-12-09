<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Download;

/** Reads a written ZIP back with PHP's own reader, so the writer is checked by code it does not share. */
final class ZipEntries {
	/**
	 * Each entry's name with its bytes and modification time, in the ZIP's order.
	 * @return list<array{name: string, bytes: string, mtime: int}>
	 * @throws \RuntimeException when the reader refuses the ZIP
	 * @psalm-suppress ForbiddenCode The reader needs a file; it is the test's own temporary one.
	 */
	public static function of(string $zipBytes): array {
		$path = (string)tempnam(sys_get_temp_dir(), 'zip');
		file_put_contents($path, $zipBytes);
		try {
			$zip = new \ZipArchive();
			if ($zip->open($path, \ZipArchive::CHECKCONS) !== true) {
				throw new \RuntimeException('Not a consistent ZIP');
			}
			$entries = [];
			for ($index = 0; $index < $zip->numFiles; $index++) {
				$stat = $zip->statIndex($index);
				$entries[] = ['name' => (string)($stat['name'] ?? ''), 'bytes' => (string)$zip->getFromIndex($index), 'mtime' => (int)($stat['mtime'] ?? 0)];
			}
			$zip->close();
			return $entries;
		} finally {
			unlink($path);
		}
	}

	/**
	 * Each entry's bytes by name.
	 * @return array<string, string>
	 */
	public static function bytes(string $zipBytes): array {
		return array_column(self::of($zipBytes), 'bytes', 'name');
	}
}
