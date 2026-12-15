<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Download;

use OCP\ISession;

/** A session held in memory, so a test sees what a route keeps between requests. */
final class MemorySession implements ISession {
	/** @var array<string, mixed> */
	public array $values = [];

	#[\Override]
	public function set(string $key, $value): void {
		$this->values[$key] = $value;
	}

	#[\Override]
	public function get(string $key) {
		return $this->values[$key] ?? null;
	}

	#[\Override]
	public function exists(string $key): bool {
		return array_key_exists($key, $this->values);
	}

	#[\Override]
	public function remove(string $key): void {
		unset($this->values[$key]);
	}

	#[\Override]
	public function clear(): void {
		$this->values = [];
	}

	#[\Override]
	public function reopen(): bool {
		return false;
	}

	#[\Override]
	public function close(): void {
	}

	#[\Override]
	public function regenerateId(bool $deleteOldSession = true, bool $updateToken = false) {
	}

	#[\Override]
	public function getId(): string {
		return 'memory';
	}
}
