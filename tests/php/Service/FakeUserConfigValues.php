<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCP\Config\IUserConfig;

/** A user config whose string values live in `$userValues`, by user and key. */
trait FakeUserConfigValues {
	/** @var array<string, array<string, string>> */
	private array $userValues = [];

	private function userConfig(): IUserConfig {
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (string $userId, string $app, string $key, string $default = ''): string => $this->userValues[$userId][$key] ?? $default);
		$config->method('setValueString')->willReturnCallback(function (string $userId, string $app, string $key, string $value): bool {
			$this->userValues[$userId][$key] = $value;
			return true;
		});
		$config->method('deleteKey')->willReturnCallback(function (string $app, string $key): void {
			$this->userValues = array_map(static fn (array $values): array => array_diff_key($values, [$key => '']), $this->userValues);
		});
		$config->method('getValues')->willReturnCallback(fn (string $userId, string $app, string $prefix = ''): array => array_filter($this->userValues[$userId] ?? [], static fn (string $key): bool => str_starts_with($key, $prefix), ARRAY_FILTER_USE_KEY));
		return $config;
	}
}
