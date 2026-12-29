<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\ClassificationState;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ClassificationStateTest extends TestCase {
	public function testAStoredStateReadsBackWhole(): void {
		$state = new ClassificationState(100, 50, 7, true, 200, 90, -60, 'next');

		$this->assertEquals($state, ClassificationState::fromJson($state->toJson()));
		$this->assertEquals(new ClassificationState(), ClassificationState::fromJson((new ClassificationState())->toJson()));
	}

	/** @return array<string, array{string}> */
	public static function unreadable(): array {
		return [
			'nothing stored' => [''],
			'no JSON' => ['{'],
			'a list' => ['[]'],
			'an assets count that is no number' => ['{"assets":"7","recheck":false}'],
			'a pass that is no number' => ['{"assets":7,"recheck":false,"finished":"100"}'],
			'a cursor that is no text' => ['{"assets":7,"recheck":false,"finished":100,"cursor":3}'],
		];
	}

	#[DataProvider('unreadable')]
	public function testAnUnreadableStateStartsOver(string $json): void {
		$this->assertEquals(new ClassificationState(), ClassificationState::fromJson($json));
	}
}
