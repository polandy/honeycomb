<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use Psr\Log\AbstractLogger;

/**
 * A logger that keeps every line with its level, message and context.
 * @psalm-suppress ImmutableDependency The stub marks the base immutable; the fake only records lines.
 */
final class AuditRecorder extends AbstractLogger {
	/** @var list<array{level: string, message: string, context: array<array-key, mixed>}> */
	public array $records = [];

	/** When set, every log call throws it. */
	public ?\Throwable $failure = null;

	/**
	 * @param mixed $level
	 * @param array<array-key, mixed> $context
	 */
	#[\Override]
	public function log($level, string|\Stringable $message, array $context = []): void {
		if ($this->failure !== null) {
			throw $this->failure;
		}
		$this->records[] = ['level' => is_string($level) ? $level : get_debug_type($level), 'message' => (string)$message, 'context' => $context];
	}

	/**
	 * The contexts of the audit lines, all at info level.
	 * @return list<array<array-key, mixed>>
	 */
	public function lines(): array {
		$lines = array_filter($this->records, static fn (array $record): bool => $record['message'] === 'honeycomb file action');
		foreach ($lines as $line) {
			if ($line['level'] !== 'info') {
				throw new \LogicException('An audit line is logged at info level');
			}
		}
		return array_values(array_column($lines, 'context'));
	}
}
