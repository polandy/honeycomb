<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Safety;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Tests\Immich\FakeLogger;
use OCP\Exceptions\AppConfigTypeConflictException;
use OCP\IAppConfig;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class OriginalsGuardTest extends TestCase {
	private FakeLogger $logger;

	#[\Override]
	protected function setUp(): void {
		$this->logger = new FakeLogger();
	}

	/** A guard over the stored value; null is a missing key. */
	private function guard(?string $stored): OriginalsGuard {
		$config = $this->createMock(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(static function (string $app, string $key, string $default = '') use ($stored): string {
			return $app === Application::APP_ID && $key === 'protect_originals' && $stored !== null ? $stored : $default;
		});
		return new OriginalsGuard($config, $this->logger);
	}

	// spec: APP-004.9
	public function testYesTurnsTheSwitchOnAndRefuses(): void {
		$guard = $this->guard('yes');

		$this->assertTrue($guard->isOn());
		$this->expectException(OriginalsProtectedException::class);
		$guard->refuse();
	}

	/** @return array<string, array{?string}> */
	public static function offValues(): array {
		return ['no' => ['no'], 'empty' => [''], 'true' => ['true'], 'capital yes' => ['Yes'], 'missing' => [null]];
	}

	// spec: APP-004.9
	#[DataProvider('offValues')]
	public function testAnyOtherValueLeavesTheSwitchOff(?string $stored): void {
		$guard = $this->guard($stored);

		$this->assertFalse($guard->isOn());
		$guard->refuse();
		$this->assertSame([], $this->logger->lines);
	}

	// spec: APP-004.9
	public function testAConfigThatCannotBeReadTurnsTheSwitchOnAndLogsOnce(): void {
		$config = $this->createMock(IAppConfig::class);
		$config->expects($this->once())->method('getValueString')->willThrowException(new AppConfigTypeConflictException('stored as an integer'));
		$guard = new OriginalsGuard($config, $this->logger);

		$this->assertTrue($guard->isOn());
		$this->assertTrue($guard->isOn());
		$this->assertSame(['error'], array_column($this->logger->lines, 'level'));
		$this->expectException(OriginalsProtectedException::class);
		$guard->refuse();
	}
}
