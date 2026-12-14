<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Capture time, camera serial and image number of a photo: the EXIF match key of ADR 0105. */
final readonly class ExifKey {
	private const string SEPARATOR = "\x1F";

	public function __construct(
		public string $time,
		public ?string $subSec,
		public string $serial,
		public string $number,
	) {
	}

	/** The key when all three fields are present; null when one is missing or blank (SELFOLDERS-002.3). */
	public static function of(?string $time, ?string $subSec, ?string $serial, ?string $number): ?self {
		$time = self::clean($time);
		$serial = self::clean($serial);
		$number = self::clean($number);
		if ($time === null || $serial === null || $number === null) {
			return null;
		}
		return new self($time, self::clean($subSec), $serial, $number);
	}

	/** The key without the subseconds, under which the library index files it. */
	public function index(): string {
		return implode(self::SEPARATOR, [$this->time, $this->serial, $this->number]);
	}

	/** Whether both keys are equal, the subseconds only when both have them. */
	public function matches(self $other): bool {
		return $this->index() === $other->index() && ($this->subSec === null || $other->subSec === null || $this->subSec === $other->subSec);
	}

	/** The key from its stored index and subseconds; null for a malformed index. */
	public static function fromIndex(string $index, ?string $subSec): ?self {
		$parts = explode(self::SEPARATOR, $index);
		return count($parts) === 3 ? self::of($parts[0], $subSec, $parts[1], $parts[2]) : null;
	}

	private static function clean(?string $value): ?string {
		$value = $value === null ? '' : trim($value, " \0");
		return $value === '' ? null : $value;
	}
}
