<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\LookalikeScope;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Tests\Service\ReasonOf;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class LookalikeScopeTest extends TestCase {
	// spec: DUPLICATES-009.5
	public function testReadsTheWordsInAnyOrderAndAllWithoutAScope(): void {
		$some = LookalikeScope::fromRequest('parent,own');
		$all = LookalikeScope::fromRequest(null);

		$this->assertSame([true, false, true], [$some->own, $some->siblings, $some->parent]);
		$this->assertSame([true, true, true], [$all->own, $all->siblings, $all->parent]);
		$this->assertSame([false, true, false], [LookalikeScope::fromRequest('siblings')->own, LookalikeScope::fromRequest('siblings')->siblings, LookalikeScope::fromRequest('siblings')->parent]);
	}

	/** @return array<string, array{string}> */
	public static function malformed(): array {
		return [
			'empty' => [''],
			'unknown word' => ['own,friends'],
			'twice' => ['own,own'],
			'empty word' => ['own,'],
			'other case' => ['Own'],
		];
	}

	// spec: DUPLICATES-009.11
	#[DataProvider('malformed')]
	public function testRefusesAMalformedScope(string $scope): void {
		$this->assertSame(Reason::BadValue, ReasonOf::call(static fn () => LookalikeScope::fromRequest($scope)));
	}
}
