<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\ColourLabel;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\WrittenState;
use PHPUnit\Framework\TestCase;

/** The undo of a trash: a restore with `unflag` saves a saved reject unflagged (IMMICH-004.34). */
final class ImmichWriteUnflagTest extends TestCase {
	use WritesToImmich;

	private const string REJECT = '00000000-0000-4000-8000-000000000001';
	private const string PICK = '00000000-0000-4000-8000-000000000002';
	private const string UPDATED_AT = '2026-11-21T20:33:35.789Z';

	#[\Override]
	protected function setUp(): void {
		$this->decisions = new FakeImmichDecisionStore();
		$this->decisions->decide('alice', 'alice-phone', new AssetDecision(self::REJECT, 3, ColourLabel::Red, Flag::Rejected, true, 1_795_000_000, 'X100V', AssetKind::Photo, self::UPDATED_AT));
		$this->decide(self::PICK, Flag::Picked, 5);
		$this->immichAnswers('POST /trash/restore/assets', 200, ['count' => 2]);
	}

	// spec: IMMICH-004.34
	public function testARestoredRejectIsSavedUnflaggedWithItsOtherFieldsAndStoredAsWrittenUnflagged(): void {
		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::REJECT, 'restore' => true, 'unflag' => true, 'immichRating' => 3],
			['assetId' => self::PICK, 'restore' => true, 'unflag' => true, 'immichRating' => 5],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::REJECT, 'state' => 'written'],
			['assetId' => self::PICK, 'state' => 'written'],
		]], $answer);
		$this->assertSame(['ids' => [self::REJECT, self::PICK]], $this->lastImmichBody('POST /trash/restore/assets'));
		$reject = $this->decisions->find('alice', 'alice-phone', [self::REJECT])[self::REJECT];
		$this->assertEquals(new AssetDecision(self::REJECT, 3, ColourLabel::Red, Flag::Unflagged, true, 1_795_000_000, 'X100V', AssetKind::Photo, self::UPDATED_AT, new WrittenState(Flag::Unflagged, 3, 3)), $reject);
		$this->assertSame(self::NOW, $this->decisions->rows['alice-phone/' . self::REJECT]['updatedAt']);
		$this->assertEquals(new WrittenState(Flag::Picked, 5, 5), $this->written(self::PICK));
		$this->assertSame(Flag::Picked, $this->decisions->find('alice', 'alice-phone', [self::PICK])[self::PICK]->flag);
	}

	// spec: IMMICH-004.34
	public function testARejectImmichDoesNotRestoreStaysRejected(): void {
		$this->immichAnswers('POST /trash/restore/assets', 403, ['message' => 'Missing required permission: asset.delete']);

		$answer = $this->write()->write($this->connection(), [['assetId' => self::REJECT, 'restore' => true, 'unflag' => true, 'immichRating' => 3]]);

		$this->assertSame(['results' => [['assetId' => self::REJECT, 'state' => 'failed', 'error' => 'scope']]], $answer);
		$reject = $this->decisions->find('alice', 'alice-phone', [self::REJECT])[self::REJECT];
		$this->assertSame([Flag::Rejected, null], [$reject->flag, $reject->written]);
	}
}
