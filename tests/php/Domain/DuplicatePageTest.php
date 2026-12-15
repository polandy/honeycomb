<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\DuplicateGroup;
use OCA\Honeycomb\Domain\DuplicatePage;
use OCA\Honeycomb\Domain\DuplicateStatus;
use OCA\Honeycomb\Domain\DuplicateTier;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class DuplicatePageTest extends TestCase {
	// spec: DUPLICATES-002.14
	public function testNoGroupIsAnEmptyPage(): void {
		$page = DuplicatePage::of([], 0, 2);

		$this->assertSame([], $page->groups);
		$this->assertSame(0, $page->total);
	}

	// spec: DUPLICATES-002.14
	public function testFewerGroupsThanALimitAreOnePage(): void {
		$page = DuplicatePage::of(self::listed(3), 0, DuplicatePage::MAX_LIMIT);

		$this->assertSame(['g0', 'g1', 'g2'], self::ids($page));
		$this->assertSame(3, $page->total);
	}

	// spec: DUPLICATES-002.14
	public function testPagesFollowEachOtherAndTheLastHoldsTheRest(): void {
		$groups = self::listed(5);

		$this->assertSame(['g0', 'g1'], self::ids(DuplicatePage::of($groups, 0, 2)));
		$this->assertSame(['g2', 'g3'], self::ids(DuplicatePage::of($groups, 2, 2)));
		$last = DuplicatePage::of($groups, 4, 2);
		$this->assertSame(['g4'], self::ids($last));
		$this->assertSame(5, $last->total);
		$this->assertSame([], self::ids(DuplicatePage::of($groups, 5, 2)));
		$this->assertSame([], self::ids(DuplicatePage::of($groups, 9, 2)));
	}

	// spec: DUPLICATES-002.14
	public function testTheAnswerNamesTheGroupsAndTheTotal(): void {
		/** @var array{groups: list<array{id: string}>, total: int} $encoded */
		$encoded = json_decode(json_encode(DuplicatePage::of(self::listed(3), 1, 1), JSON_THROW_ON_ERROR), true);

		$this->assertSame(['groups', 'total'], array_keys($encoded));
		$this->assertSame(3, $encoded['total']);
		$this->assertSame(['g1'], array_column($encoded['groups'], 'id'));
	}

	/** @return array<string, array{int, int}> */
	public static function badWindows(): array {
		return [
			'negative offset' => [-1, 2],
			'zero limit' => [0, 0],
			'limit over the most' => [0, DuplicatePage::MAX_LIMIT + 1],
		];
	}

	// spec: DUPLICATES-002.14
	#[DataProvider('badWindows')]
	public function testABadOffsetOrLimitIsABadValue(int $offset, int $limit): void {
		try {
			DuplicatePage::of(self::listed(1), $offset, $limit);
			$this->fail('A bad window was accepted');
		} catch (InvalidRequestException $error) {
			$this->assertSame(Reason::BadValue, $error->reason);
		}
	}

	/** @return list<DuplicateGroup> */
	private static function listed(int $count): array {
		$copy = new DuplicateCopy(1, 'A', [['fileId' => 1, 'name' => 'a.jpg', 'size' => 1, 'etag' => 'e', 'role' => 'rendered']]);
		return array_map(static fn (int $index): DuplicateGroup => new DuplicateGroup("g$index", DuplicateTier::Exact, DuplicateStatus::Clear, null, [$copy], 0, null, 0), $count === 0 ? [] : range(0, $count - 1));
	}

	/** @return list<string> */
	private static function ids(DuplicatePage $page): array {
		return array_map(static fn (DuplicateGroup $group): string => $group->id, $page->groups);
	}
}
