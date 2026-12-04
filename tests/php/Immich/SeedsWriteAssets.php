<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;

/** Five assets, four of them decided and answered by Immich, for the tests of `ImmichWrite`. */
trait SeedsWriteAssets {
	private const string REJECT = '00000000-0000-4000-8000-000000000001';
	private const string RESTORED = '00000000-0000-4000-8000-000000000002';
	private const string RATED = '00000000-0000-4000-8000-000000000003';
	private const string PICK = '00000000-0000-4000-8000-000000000004';
	private const string UNDECIDED = '00000000-0000-4000-8000-000000000005';
	private const string KEPT_AT = '2026-11-29T10:00:00.000Z';

	private function seedAssets(): void {
		$this->decisions = new FakeImmichDecisionStore();
		$this->decide(self::REJECT, Flag::Rejected, 0);
		$this->decide(self::RESTORED, Flag::Unflagged, 2);
		$this->decide(self::RATED, Flag::Rejected, 4);
		$this->decide(self::PICK, Flag::Picked, 5);
		$this->immichAnswers('DELETE /assets', 204);
		$this->immichAnswers('POST /trash/restore/assets', 200, ['count' => 1]);
		foreach ([self::REJECT, self::RESTORED, self::RATED, self::PICK] as $id) {
			$this->immichAnswers('PUT /assets/' . $id, 200, ['id' => $id]);
		}
	}
}
