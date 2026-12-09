<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

use Psr\Log\LoggerInterface;

/** Writes a ZIP as a stream of byte strings, one file open at a time: stored entries, ZIP64, UTF-8 names (ADR 0093). */
final class ZipStream {
	/** The last entry, naming each file that could not be written in full (DOWNLOAD-001.9). */
	public const string PROBLEMS = 'download-problems.txt';
	private const int LOCAL_HEADER = 0x04034b50;
	private const int DATA_DESCRIPTOR = 0x08074b50;
	private const int CENTRAL_HEADER = 0x02014b50;
	private const int ZIP64_END = 0x06064b50;
	private const int ZIP64_LOCATOR = 0x07064b50;
	private const int END = 0x06054b50;
	private const int VERSION = 45;
	/** Made by Unix (3) with version 4.5, so the file mode below applies. */
	private const int MADE_BY = 0x032D;
	/** Sizes follow in a data descriptor (bit 3), names are UTF-8 (bit 11). */
	private const int FLAGS = 0x0808;
	private const int STORED = 0;
	private const int ZIP64_EXTRA = 1;
	/** The extended timestamp field, which carries the modification time in UTC. */
	private const int TIME_EXTRA = 0x5455;
	private const int TIME_MODIFIED = 1;
	private const int MAX_SIGNED_32 = 0x7FFFFFFF;
	private const int FILE_MODE = 0100644 << 16;
	private const int MAX_16 = 0xFFFF;
	private const int MAX_32 = 0xFFFFFFFF;
	private const int ZIP64_END_SIZE = 44;
	/** The earliest and latest times a DOS date holds. */
	private const int DOS_FIRST = 315_532_800;
	private const int DOS_LAST = 4_354_819_198;
	private const int DOS_YEAR = 1980;

	public function __construct(
		private LoggerInterface $logger,
	) {
	}

	/**
	 * The ZIP of `$files` in their order; a file that fails is named in the last entry, at time `$now`.
	 * @param iterable<DownloadFile> $files
	 * @return \Generator<int, string>
	 */
	public function write(iterable $files, int $now): \Generator {
		$offset = 0;
		$central = [];
		$problems = '';
		foreach ($files as $file) {
			$handle = $this->open($file);
			if ($handle === null) {
				$problems .= "{$file->name}: could not be opened, left out\n";
				continue;
			}
			try {
				$chunks = FileChunks::read($handle);
				[$record, $length] = yield from $this->entry($file->name, $file->file->getMTime(), $chunks, $offset);
			} finally {
				fclose($handle);
			}
			$central[] = $record;
			$offset += $length;
			$read = $chunks->getReturn();
			$size = (int)$file->file->getSize();
			if ($read < $size) {
				$problems .= "{$file->name}: read $read of $size bytes, the entry is incomplete\n";
			}
		}
		if ($problems !== '') {
			[$record, $length] = yield from $this->entry(self::PROBLEMS, $now, [$problems], $offset);
			$central[] = $record;
			$offset += $length;
		}
		yield from $central;
		yield self::end(count($central), strlen(implode('', $central)), $offset);
	}

	/** @return resource|null the file opened for reading, or null when it vanished or may not be read */
	private function open(DownloadFile $file) {
		try {
			$handle = $file->file->fopen('rb');
		} catch (\Exception $failure) {
			$this->logger->warning('A file of a download could not be opened', ['exception' => $failure]);
			return null;
		}
		return is_resource($handle) ? $handle : null;
	}

	/**
	 * One entry: its local header, its bytes and its data descriptor; returns its central record and length.
	 * @param iterable<string> $chunks
	 * @return \Generator<int, string, mixed, array{string, int}>
	 */
	private function entry(string $name, int $mtime, iterable $chunks, int $offset): \Generator {
		$time = self::dosTime($mtime);
		$utc = pack('vvCV', self::TIME_EXTRA, 5, self::TIME_MODIFIED, min(max($mtime, 0), self::MAX_SIGNED_32));
		$header = pack('VvvvVVVVvv', self::LOCAL_HEADER, self::VERSION, self::FLAGS, self::STORED, $time, 0, self::MAX_32, self::MAX_32, strlen($name), 20 + strlen($utc))
			. $name . pack('vvPP', self::ZIP64_EXTRA, 16, 0, 0) . $utc;
		yield $header;
		$crc = hash_init('crc32b');
		$size = 0;
		foreach ($chunks as $chunk) {
			hash_update($crc, $chunk);
			$size += strlen($chunk);
			yield $chunk;
		}
		$checksum = (int)hexdec(hash_final($crc));
		$descriptor = pack('VVPP', self::DATA_DESCRIPTOR, $checksum, $size, $size);
		yield $descriptor;
		$record = pack('VvvvvVVVVvvvvvVV', self::CENTRAL_HEADER, self::MADE_BY, self::VERSION, self::FLAGS, self::STORED, $time, $checksum, self::MAX_32, self::MAX_32, strlen($name), 28 + strlen($utc), 0, 0, 0, self::FILE_MODE, self::MAX_32)
			. $name . pack('vvPPP', self::ZIP64_EXTRA, 24, $size, $size, $offset) . $utc;
		return [$record, strlen($header) + $size + strlen($descriptor)];
	}

	/** The ZIP64 end record, its locator and the classic end record. */
	private static function end(int $entries, int $centralSize, int $centralOffset): string {
		$zip64End = $centralOffset + $centralSize;
		return pack('VPvvVVPPPP', self::ZIP64_END, self::ZIP64_END_SIZE, self::MADE_BY, self::VERSION, 0, 0, $entries, $entries, $centralSize, $centralOffset)
			. pack('VVPV', self::ZIP64_LOCATOR, 0, $zip64End, 1)
			. pack('VvvvvVVv', self::END, 0, 0, min($entries, self::MAX_16), min($entries, self::MAX_16), min($centralSize, self::MAX_32), min($centralOffset, self::MAX_32), 0);
	}

	/** The time in UTC as a DOS date and time, date in the high word. */
	private static function dosTime(int $time): int {
		[$year, $month, $day, $hour, $minute, $second] = array_map('intval', explode(' ', gmdate('Y n j G i s', min(max($time, self::DOS_FIRST), self::DOS_LAST))));
		return (($year - self::DOS_YEAR) << 25) | ($month << 21) | ($day << 16) | ($hour << 11) | ($minute << 5) | intdiv($second, 2);
	}
}
