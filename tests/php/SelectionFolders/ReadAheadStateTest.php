<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\ReadAheadState;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ReadAheadStateTest extends TestCase {
	// spec: SELFOLDERS-002.34
	public function testAStateSurvivesItsStoredForm(): void {
		foreach ([new ReadAheadState(3, 10, false, 500), new ReadAheadState(3, 10, false, 500, true)] as $state) {
			$this->assertEquals($state, ReadAheadState::fromJson($state->toJson()));
		}
	}

	public function testAStateOfAnEarlierVersionIsNotTooLarge(): void {
		$this->assertEquals(new ReadAheadState(3, 10, false, 500, false, ''), ReadAheadState::fromJson('{"done":3,"total":10,"complete":false,"nextAt":500}'));
	}

	// spec: SELFOLDERS-002.47
	public function testAStateOfAnEarlierPixelFormatHasNoCurrentPixels(): void {
		$this->assertFalse(ReadAheadState::fromJson('{"done":3,"total":3,"complete":true,"nextAt":500,"tooLarge":false}')?->hasCurrentPixels());
		$this->assertTrue(ReadAheadState::fromJson((new ReadAheadState(3, 3, true, 500))->toJson())?->hasCurrentPixels());
	}

	/** @return array<string, array{string}> */
	public static function malformed(): array {
		return ['nothing stored' => [''], 'no JSON' => ['{'], 'a list' => ['[1,2]'], 'a text count' => ['{"done":"3","total":10,"complete":false,"nextAt":5}'], 'no time' => ['{"done":3,"total":10,"complete":false}']];
	}

	// spec: SELFOLDERS-002.34
	#[DataProvider('malformed')]
	public function testAMalformedStateCountsAsNone(string $stored): void {
		$this->assertNull(ReadAheadState::fromJson($stored));
	}
}
