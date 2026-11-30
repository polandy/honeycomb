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
use OCA\Honeycomb\Immich\ImmichWriteStats;
use OCA\Honeycomb\Immich\WrittenState;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Stats\StatsDay;
use OCA\Honeycomb\Service\Stats\StatsService;
use OCA\Honeycomb\Tests\Service\FakeStatsStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\IUser;
use OCP\IUserManager;

/** A write of Alice's phone connection against the fake Immich server and decision store. */
trait WritesToImmich {
	use FakeImmichServer;

	private const int NOW = 1_796_000_000;

	private FakeImmichDecisionStore $decisions;
	private FakeStatsStore $stats;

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
		$time->method('getTime')->willReturn(self::NOW);
		return new ImmichWrite(new ImmichClient($this->immichClients(), $files, new FakeLogger()), $this->decisions, $time, $this->writeStats($time));
	}

	private function writeStats(ITimeFactory $time): ImmichWriteStats {
		$this->stats = new FakeStatsStore();
		$time->method('getDateTime')->willReturnCallback(static fn (string $at = 'now', ?\DateTimeZone $zone = null): \DateTime => (new \DateTime('@' . self::NOW))->setTimezone($zone ?? new \DateTimeZone('UTC')));
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(static fn (string $userId, string $app, string $key, string $default = ''): string => $default);
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(static fn (string $uid): ?IUser => $uid === 'alice' ? $user : null);
		return new ImmichWriteStats(new StatsService($this->stats, new StatsDay($config, $time), new SettingsService($config), new FakeLogger()), $users);
	}

	/** @return array<string, int> Alice's counters of the day of the write, by metric */
	private function counted(): array {
		return $this->stats->rows['alice'][gmdate('Y-m-d', self::NOW)] ?? [];
	}

	private function connection(): Connection {
		return new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
	}
}
