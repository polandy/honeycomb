<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\RulePreview;
use OCP\IUser;

/** Computes what a pair rule would do before it is stored (DUPLICATES-007.10). */
final class PairRulePreviewer {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private PairRules $rules,
		private DuplicateFinder $duplicates,
	) {
	}

	/**
	 * The preview of keeping `$keep` between the folders `$a` and `$b`, changing nothing.
	 * @throws \OCA\Honeycomb\Domain\InvalidRequestException with `bad-path`, `bad-value` or `locked`
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotFoundException when a path is no folder
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotReadableException when the user may not read one
	 * @throws \OCP\DB\Exception
	 */
	public function preview(IUser $user, mixed $a, mixed $b, mixed $keep): RulePreview {
		$target = $this->rules->target($user, $a, $b, $keep, true);
		$library = $this->duplicates->library($user, '', $target['rule']);
		return RulePreview::of($library->groups, $target['a'], $target['b'], (string)$target['keep']);
	}
}
