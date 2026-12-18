<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\PairRule;
use OCA\Honeycomb\Domain\Store\PairRuleStore;

/** The pair rules in memory, by user and folder pair. */
final class FakePairRuleStore implements PairRuleStore {
	/** @var array<string, array<string, PairRule>> */
	public array $rows = [];

	#[\Override]
	public function rules(string $userId): array {
		return array_values($this->rows[$userId] ?? []);
	}

	#[\Override]
	public function set(string $userId, PairRule $rule): void {
		$this->rows[$userId][$rule->folderId . '-' . $rule->partnerId] = $rule;
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		unset($this->rows[$userId]);
	}
}
