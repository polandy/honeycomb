<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\PairRule;

/** Where a user's pair rules are kept, by folder file ids (DUPLICATES-007, ADR 0121). */
interface PairRuleStore extends UserRowStore {
	/**
	 * The user's rules, migrated rules in their list order.
	 * @return list<PairRule>
	 * @throws \OCP\DB\Exception
	 */
	public function rules(string $userId): array;

	/**
	 * Stores `$rule`, replacing the earlier rule of the same folder and partner.
	 * @throws \OCP\DB\Exception
	 */
	public function set(string $userId, PairRule $rule): void;
}
