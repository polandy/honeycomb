<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\FileRowColumns;
use PHPUnit\Framework\TestCase;

/** The EXIF match key keeps to the length of its columns, whatever a file claims (SELFOLDERS-002.36). */
final class ExifKeyTest extends TestCase {
	use FileRowColumns;

	private const string TIME = '2026:07:31 10:15:00';
	private const int KEY_COLUMN = 255;
	private const int SUBSEC_COLUMN = 16;

	// spec: SELFOLDERS-002.36
	public function testATimeLongerThanARealOneGivesNoKey(): void {
		$this->assertNull(ExifKey::of(str_repeat('2', 300), '12', 'Maker', 'Body'));
		$this->assertNull(ExifKey::of(str_repeat('2', ExifKey::MAX_TIME_LENGTH + 1), null, 'Maker', 'Body'));
		$this->assertSame(self::TIME, ExifKey::of(self::TIME, null, 'Maker', 'Body')?->time);
	}

	// spec: SELFOLDERS-002.36
	public function testOverLongSubsecondsAreCutToTheirColumn(): void {
		$this->assertSame(str_repeat('1', self::SUBSEC_COLUMN), ExifKey::of(self::TIME, str_repeat('1', 40), 'Maker', 'Body')?->subSec);
		$this->assertSame(str_repeat('é', self::SUBSEC_COLUMN / 2), ExifKey::of(self::TIME, str_repeat('é', 40), 'Maker', 'Body')?->subSec);
	}

	// spec: SELFOLDERS-002.36
	public function testShortBlankAndMissingSubsecondsStayAsTheyAre(): void {
		$subSec = static fn (?string $value): ?string => ExifKey::of(self::TIME, $value, 'Maker', 'Body')?->subSec;

		$this->assertSame(['0', '03', null, null], [$subSec('0'), $subSec('03'), $subSec(' '), $subSec(null)]);
	}

	// spec: SELFOLDERS-002.36
	public function testTheLongestKeyFitsItsColumn(): void {
		$key = ExifKey::of(str_repeat('2', ExifKey::MAX_TIME_LENGTH), str_repeat('1', 40), str_repeat('m', 300), str_repeat('b', 300));

		$this->assertNotNull($key);
		$row = new FileRow(1, 'copy', 1, null, '/A.JPG', 1, 'e', 'rendered', 'e', false, new DocumentIds(), $key, null, null, null);
		$stored = self::fileValues($row);
		$this->assertIsString($stored['exif_key']);
		$this->assertStringContainsString($key->index(), $stored['exif_key']);
		$this->assertLessThanOrEqual(self::KEY_COLUMN, strlen($stored['exif_key']));
		$this->assertSame(str_repeat('1', self::SUBSEC_COLUMN), $stored['exif_subsec']);
	}
}
