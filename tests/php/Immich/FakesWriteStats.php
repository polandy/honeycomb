<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Stats\ImmichWriteStats;
use OCA\Honeycomb\Service\Stats\StatsDay;
use OCA\Honeycomb\Service\Stats\StatsService;
use OCA\Honeycomb\Tests\Service\FakeStatsStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\MockObject\Stub;

/** The write's statistics of Alice against an in-memory store. */
trait FakesWriteStats {
	private FakeStatsStore $stats;

	private function writeStats(ITimeFactory&Stub $time, int $now): ImmichWriteStats {
		$this->stats = new FakeStatsStore();
		$time->method('getDateTime')->willReturnCallback(static fn (string $at = 'now', ?\DateTimeZone $zone = null): \DateTime => (new \DateTime('@' . $now))->setTimezone($zone ?? new \DateTimeZone('UTC')));
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(static fn (string $userId, string $app, string $key, string $default = ''): string => $default);
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(static fn (string $uid): ?IUser => $uid === 'alice' ? $user : null);
		return new ImmichWriteStats(new StatsService($this->stats, new StatsDay($config, $time), new SettingsService($config), new FakeLogger()), $users);
	}

	/** @return array<string, int> Alice's counters of the day of the write, by metric */
	private function counted(int $now): array {
		$counted = $this->stats->rows['alice'][gmdate('Y-m-d', $now)] ?? [];
		ksort($counted);
		return $counted;
	}
}
