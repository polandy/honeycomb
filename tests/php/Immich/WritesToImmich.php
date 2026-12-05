<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichWrite;
use OCA\Honeycomb\Immich\WrittenState;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCP\AppFramework\Utility\ITimeFactory;

/** A write of Alice's phone connection against the fake Immich server and decision store. */
trait WritesToImmich {
	use FakeImmichServer;
	use ProtectsOriginals;
	use FakesWriteStats;

	private const int NOW = 1_796_000_000;

	private FakeImmichDecisionStore $decisions;
	/** The clock of the write, in seconds; a test moves it on. */
	private int $now = self::NOW;

	private function decide(string $assetId, Flag $flag, int $rating): void {
		$this->decisions->decide('alice', 'alice-phone', new AssetDecision($assetId, $rating, null, $flag, false, 1_795_000_000, null, AssetKind::Photo, '2026-11-21T20:33:35.789Z'));
	}

	private function written(string $assetId): ?WrittenState {
		return $this->decisions->find('alice', 'alice-phone', [$assetId])[$assetId]->written;
	}

	private function write(): ImmichWrite {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return new ImmichWrite(new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock()), $this->decisions, $time, $this->writeStats($time, self::NOW), $this->originalsGuard());
	}

	private function connection(): Connection {
		return new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
	}
}
