<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\SearchQuery;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SearchQueryTest extends TestCase {
	// spec: SEARCH-004.1
	public function testEveryWordMustOccurInTheNameCaseFolded(): void {
		$query = SearchQuery::fromRequest('  img  0042 ');

		$this->assertSame(['img', '0042'], $query->words);
		$this->assertTrue($query->matches('IMG_0042'));
		$this->assertTrue($query->matches('0042-img'));
		$this->assertFalse($query->matches('IMG_0043'));
		$this->assertFalse($query->matches('DSC_0042'));
	}

	// spec: SEARCH-004.10
	public function testTwoAndTwoHundredCharactersAreAccepted(): void {
		$this->assertSame(['ab'], SearchQuery::fromRequest(' ab ')->words);
		$this->assertSame([str_repeat('ä', 200)], SearchQuery::fromRequest(str_repeat('Ä', 200))->words);
	}

	/** @return array<string, array{string}> */
	public static function badQueries(): array {
		return [
			'empty' => [''],
			'one character after trimming' => ['  a  '],
			'201 characters' => [str_repeat('a', 201)],
			'no UTF-8' => ["a\xff"],
		];
	}

	// spec: SEARCH-004.10
	#[DataProvider('badQueries')]
	public function testAShortLongOrBrokenQueryIsABadValue(string $q): void {
		try {
			SearchQuery::fromRequest($q);
			$this->fail('the query was accepted');
		} catch (InvalidRequestException $e) {
			$this->assertSame(Reason::BadValue, $e->reason);
		}
	}
}
