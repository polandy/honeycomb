<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\PairRuleMapper;
use OCA\Honeycomb\Domain\PairRule;

/** The pair rules against a real database (DUPLICATES-007, ADR 0121). */
final class PairRuleMapperTest extends DbTestCase {
	private PairRuleMapper $mapper;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->mapper = new PairRuleMapper($this->db);
	}

	// spec: DUPLICATES-007.9
	public function testARuleReplacesTheEarlierOneOfItsPair(): void {
		$this->mapper->set('alice', new PairRule(10, 20, 20, 0));
		$this->mapper->set('alice', new PairRule(10, 20, null, 0));
		$this->mapper->set('alice', new PairRule(10, 30, 10, 0));
		$this->mapper->set('bob', new PairRule(10, 20, 10, 0));

		$this->assertEquals([new PairRule(10, 20, null, 0), new PairRule(10, 30, 10, 0)], $this->mapper->rules('alice'));
		$this->assertEquals([new PairRule(10, 20, 10, 0)], $this->mapper->rules('bob'));
	}

	// spec: DUPLICATES-007.8
	public function testMigratedRulesComeInListOrderAndARepeatWritesNothingTwice(): void {
		$this->mapper->set('alice', new PairRule(40, 0, 40, 1));
		$this->mapper->set('alice', new PairRule(50, 0, 50, 0));
		$this->mapper->set('alice', new PairRule(40, 0, 40, 1));

		$this->assertEquals([new PairRule(50, 0, 50, 0), new PairRule(40, 0, 40, 1)], $this->mapper->rules('alice'));
	}

	public function testForgetUserRemovesOnlyThatUsersRows(): void {
		$this->mapper->set('alice', new PairRule(10, 20, 20, 0));
		$this->mapper->set('bob', new PairRule(10, 20, 10, 0));

		$this->mapper->forgetUser('alice');

		$this->assertSame([], $this->mapper->rules('alice'));
		$this->assertCount(1, $this->mapper->rules('bob'));
	}
}
