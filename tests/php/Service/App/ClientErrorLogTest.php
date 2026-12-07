<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\App;

use OCA\Honeycomb\Domain\ClientError;
use OCA\Honeycomb\Service\App\ClientErrorLog;
use OCA\Honeycomb\Tests\Service\AuditRecorder;
use OCP\IAppConfig;
use OCP\IUser;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ClientErrorLogTest extends TestCase {
	private AuditRecorder $logger;

	#[\Override]
	protected function setUp(): void {
		$this->logger = new AuditRecorder();
	}

	/** The log over `client_error_log` set to `$value`; null is a missing key, an exception one that cannot be read. */
	private function log(string|\Exception|null $value): ClientErrorLog {
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(static function (string $app, string $key, string $default = '') use ($value): string {
			if ($value instanceof \Exception) {
				throw $value;
			}
			return $key === ClientErrorLog::KEY ? ($value ?? $default) : $default;
		});
		return new ClientErrorLog($config, $this->logger);
	}

	private function alice(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	private static function error(): ClientError {
		return ClientError::fromRequest(
			name: 'TypeError',
			message: 'Could not write /Photos/Trip/IMG_1.jpg.xmp',
			stack: "TypeError: x\n    at f (https://c.example/apps/honeycomb/js/honeycomb-main-A.mjs?v=1:2:3)\n    at g (https://c.example/index.php/apps/honeycomb/api/v1/entries?path=%2FPhotos)",
			version: '0.6.0',
			count: 4,
		);
	}

	// spec: APP-004.13, APP-004.14
	public function testWritesOneWarningWithTheScrubbedFieldsAndTheUser(): void {
		$this->log(null)->write($this->alice(), self::error());

		$this->assertSame([[
			'level' => 'warning',
			'message' => 'honeycomb client error',
			'context' => [
				'userId' => 'alice',
				'errorName' => 'TypeError',
				'errorMessage' => 'Could not write <path>',
				'stack' => "TypeError: x\n    at f (honeycomb/js/honeycomb-main-A.mjs:2:3)\n    at g (<url>)",
				'appVersion' => '0.6.0',
				'count' => 4,
			],
		]], $this->logger->records);
	}

	/** @return array<string, array{string|null}> */
	public static function onValues(): array {
		return ['missing key' => [null], 'yes' => ['yes'], 'empty' => [''], 'other value' => ['off']];
	}

	// spec: APP-004.15
	#[DataProvider('onValues')]
	public function testLogsUnlessTheSwitchSaysNo(?string $value): void {
		$log = $this->log($value);

		$log->write($this->alice(), self::error());

		$this->assertTrue($log->isOn());
		$this->assertCount(1, $this->logger->records);
	}

	// spec: APP-004.15
	public function testWithTheSwitchOffLogsNothing(): void {
		$log = $this->log('no');

		$log->write($this->alice(), self::error());

		$this->assertFalse($log->isOn());
		$this->assertSame([], $this->logger->records);
	}

	// spec: APP-004.15
	public function testASwitchThatCannotBeReadTurnsItOffAndLogsOneError(): void {
		$log = $this->log(new \RuntimeException('config broken'));

		$log->write($this->alice(), self::error());
		$log->write($this->alice(), self::error());

		$this->assertFalse($log->isOn());
		$this->assertSame([['error', 'Could not read client_error_log, so browser errors are not logged']], array_map(static fn (array $record): array => [$record['level'], $record['message']], $this->logger->records));
	}
}
