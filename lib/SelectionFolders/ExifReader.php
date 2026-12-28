<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Service\Xmp\JpegXmp;

/** Reads the EXIF match key and the orientation from a JPEG's Exif segment or a TIFF-based RAW, and the XMP packet a DNG or a JPEG embeds (ADR 0105, 0113, 0117). */
final readonly class ExifReader {
	private const string JPEG_START = "\xFF\xD8";
	private const string EXIF_HEADER = "Exif\x00\x00";
	private const int APP1 = 0xE1;
	private const int START_OF_SCAN = 0xDA;
	private const int FILL = 0xFF;
	private const int EXIF_IFD = 0x8769;
	private const int XMP = 700;
	private const int DATE_TIME_ORIGINAL = 0x9003;
	private const int SUBSEC_TIME_ORIGINAL = 0x9291;
	private const int MAKE = 0x010F;
	private const int MODEL = 0x0110;
	private const int ORIENTATION = 0x0112;
	private const int MAX_ORIENTATION = 8;
	private const int ENTRY_SIZE = 12;
	private const int MAX_ENTRIES = 1000;
	/** Byte size per TIFF field type: BYTE, ASCII, SHORT, LONG, RATIONAL, SBYTE, UNDEFINED. */
	private const array TYPE_SIZES = [1 => 1, 2 => 1, 3 => 2, 4 => 4, 5 => 8, 6 => 1, 7 => 1];

	/** The key and the XMP packet of the photo's TIFF header, for a JPEG else of its XMP segment; both null where the bytes hold none, and its orientation. */
	public function read(string $bytes): ExifFacts {
		[$tiff, $embedded] = str_starts_with($bytes, self::JPEG_START) ? self::jpegSegments($bytes) : [$bytes, null];
		$order = $tiff === null ? null : self::byteOrder($tiff);
		if ($tiff === null || $order === null) {
			return new ExifFacts(null, $embedded);
		}
		$first = self::ifd($tiff, $order, self::long($tiff, $order, 4));
		$exif = isset($first[self::EXIF_IFD]) ? self::ifd($tiff, $order, self::number($tiff, $order, $first[self::EXIF_IFD]) ?? -1) : [];
		$fields = [];
		foreach ([self::DATE_TIME_ORIGINAL, self::SUBSEC_TIME_ORIGINAL, self::MAKE, self::MODEL] as $tag) {
			$entry = $exif[$tag] ?? $first[$tag] ?? null;
			$fields[$tag] = $entry === null ? null : self::text($tiff, $order, $entry);
		}
		$key = ExifKey::of($fields[self::DATE_TIME_ORIGINAL], $fields[self::SUBSEC_TIME_ORIGINAL], $fields[self::MAKE], $fields[self::MODEL]);
		$xmp = isset($first[self::XMP]) ? self::raw($tiff, $order, $first[self::XMP]) : null;
		return new ExifFacts($key, $xmp ?? $embedded, self::orientation($tiff, $order, $first));
	}

	/**
	 * The orientation the first IFD states; upright where it states none or an invalid one.
	 * @param array<int, array{type: int, count: int, at: int}> $first
	 */
	private static function orientation(string $tiff, string $order, array $first): int {
		$value = isset($first[self::ORIENTATION]) ? self::number($tiff, $order, $first[self::ORIENTATION]) : null;
		return $value !== null && $value >= ExifFacts::UPRIGHT && $value <= self::MAX_ORIENTATION ? $value : ExifFacts::UPRIGHT;
	}

	/**
	 * The TIFF bytes of a JPEG's first Exif segment and the packet of its first standard XMP segment, before the image data; null where there is none.
	 * @return array{?string, ?string}
	 */
	private static function jpegSegments(string $bytes): array {
		[$tiff, $xmp] = [null, null];
		$at = strlen(self::JPEG_START);
		$length = strlen($bytes);
		while ($at + 4 <= $length && $bytes[$at] === "\xFF") {
			$marker = ord($bytes[$at + 1]);
			if ($marker === self::FILL) {
				$at++;
				continue;
			}
			if ($marker === self::START_OF_SCAN) {
				break;
			}
			$size = (ord($bytes[$at + 2]) << 8) | ord($bytes[$at + 3]);
			$payload = substr($bytes, $at + 4, max(0, $size - 2));
			if ($marker === self::APP1 && str_starts_with($payload, self::EXIF_HEADER)) {
				$tiff ??= substr($payload, strlen(self::EXIF_HEADER));
			} elseif ($marker === self::APP1 && str_starts_with($payload, JpegXmp::XMP_HEADER)) {
				$xmp ??= substr($payload, strlen(JpegXmp::XMP_HEADER));
			}
			$at += 2 + $size;
		}
		return [$tiff, $xmp];
	}

	/** 'v' for little-endian, 'n' for big-endian TIFF; null for none. */
	private static function byteOrder(string $tiff): ?string {
		return match (substr($tiff, 0, 4)) {
			"II*\x00" => 'v',
			"MM\x00*" => 'n',
			default => null,
		};
	}

	/**
	 * The entries of the IFD at `$offset` by tag; none for an offset outside the bytes.
	 * @return array<int, array{type: int, count: int, at: int}>
	 */
	private static function ifd(string $tiff, string $order, int $offset): array {
		$count = $offset < 8 ? null : self::short($tiff, $order, $offset);
		if ($count === null || $count > self::MAX_ENTRIES) {
			return [];
		}
		$entries = [];
		for ($index = 0; $index < $count; $index++) {
			$at = $offset + 2 + $index * self::ENTRY_SIZE;
			$tag = self::short($tiff, $order, $at);
			$type = self::short($tiff, $order, $at + 2);
			$values = self::long($tiff, $order, $at + 4);
			if ($tag === null || $type === null || !isset(self::TYPE_SIZES[$type])) {
				continue;
			}
			$size = self::TYPE_SIZES[$type] * $values;
			$entries[$tag] = ['type' => $type, 'count' => $values, 'at' => $size <= 4 ? $at + 8 : self::long($tiff, $order, $at + 8)];
		}
		return $entries;
	}

	/** @param array{type: int, count: int, at: int} $entry */
	private static function raw(string $tiff, string $order, array $entry): ?string {
		$size = self::TYPE_SIZES[$entry['type']] * $entry['count'];
		$bytes = substr($tiff, $entry['at'], $size);
		return strlen($bytes) === $size && $size > 0 ? $bytes : null;
	}

	/**
	 * An ASCII field as text, a SHORT or LONG one as its number.
	 * @param array{type: int, count: int, at: int} $entry
	 */
	private static function text(string $tiff, string $order, array $entry): ?string {
		if ($entry['type'] === 3 || $entry['type'] === 4) {
			$number = self::number($tiff, $order, $entry);
			return $number === null ? null : (string)$number;
		}
		$raw = self::raw($tiff, $order, $entry);
		return $raw === null ? null : rtrim($raw, "\0 ");
	}

	/** @param array{type: int, count: int, at: int} $entry */
	private static function number(string $tiff, string $order, array $entry): ?int {
		return match ($entry['type']) {
			3 => self::short($tiff, $order, $entry['at']),
			4 => self::long($tiff, $order, $entry['at']),
			default => null,
		};
	}

	private static function short(string $tiff, string $order, int $at): ?int {
		$bytes = substr($tiff, $at, 2);
		$value = strlen($bytes) === 2 ? unpack($order, $bytes) : false;
		return $value === false ? null : (int)$value[1];
	}

	private static function long(string $tiff, string $order, int $at): int {
		$bytes = substr($tiff, $at, 4);
		$value = strlen($bytes) === 4 ? unpack($order === 'v' ? 'V' : 'N', $bytes) : false;
		return $value === false ? -1 : (int)$value[1];
	}
}
