<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Capture time, make and model of a photo, with its subseconds: the EXIF match key of ADR 0117. */
final readonly class ExifKey {
	/** The longest make or model kept, so the stored key fits its column. */
	public const int MAX_FIELD_LENGTH = 100;
	/** A real capture time has 19 bytes; a longer value than this is none. */
	public const int MAX_TIME_LENGTH = 32;
	/** The length of the `exif_subsec` column. */
	private const int MAX_SUBSEC_LENGTH = 16;
	private const string SEPARATOR = "\x1F";
	private const int FIELDS = 3;

	public function __construct(
		public string $time,
		public ?string $subSec,
		public string $make,
		public string $model,
	) {
	}

	/** The key when capture time, make and model are present; null when one is missing or blank or the time is no real one (SELFOLDERS-002.3, .36). */
	public static function of(?string $time, ?string $subSec, ?string $make, ?string $model): ?self {
		$time = self::clean($time);
		$make = self::clean($make);
		$model = self::clean($model);
		$subSec = self::clean($subSec);
		if ($time === null || strlen($time) > self::MAX_TIME_LENGTH || $make === null || $model === null) {
			return null;
		}
		return new self($time, $subSec === null ? null : mb_strcut($subSec, 0, self::MAX_SUBSEC_LENGTH), mb_strcut($make, 0, self::MAX_FIELD_LENGTH), mb_strcut($model, 0, self::MAX_FIELD_LENGTH));
	}

	/** The key without the subseconds, under which the library index files it. */
	public function index(): string {
		return implode(self::SEPARATOR, [$this->time, $this->make, $this->model]);
	}

	/** Whether both keys are equal, the subseconds only when both have them, as digits without trailing zeros. */
	public function matches(self $other): bool {
		return $this->index() === $other->index() && ($this->subSec === null || $other->subSec === null || self::fraction($this->subSec) === self::fraction($other->subSec));
	}

	/** The key from its stored index and subseconds; null for a malformed index. */
	public static function fromIndex(string $index, ?string $subSec): ?self {
		$parts = explode(self::SEPARATOR, $index);
		return count($parts) === self::FIELDS ? self::of($parts[0], $subSec, $parts[1], $parts[2]) : null;
	}

	/** The subseconds as a fraction's digits: `30` and `3` are the same tenths, `03` is not. */
	private static function fraction(string $subSec): string {
		return rtrim($subSec, '0');
	}

	private static function clean(?string $value): ?string {
		$value = $value === null ? '' : trim(mb_scrub($value, 'UTF-8'), " \0");
		return $value === '' ? null : $value;
	}
}
