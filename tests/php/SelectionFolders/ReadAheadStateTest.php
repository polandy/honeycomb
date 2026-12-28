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
		$state = new ReadAheadState(3, 10, false, 500);

		$this->assertEquals($state, ReadAheadState::fromJson($state->toJson()));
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
