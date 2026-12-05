<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCP\IConfig;

/** Counts the database queries of a run through Nextcloud's query log, as `scripts/measure-scale.php` does. */
final class QueryCounter {
	public const string LOG_KEY = 'query_log_file';

	public function __construct(
		private IConfig $config,
	) {
	}

	/**
	 * The result of `$run` and the number of queries it ran; the log is off again afterwards.
	 * @template T
	 * @param callable(): T $run
	 * @return array{T, int}
	 */
	public function count(callable $run): array {
		$log = tempnam(sys_get_temp_dir(), 'honeycomb-queries-');
		if ($log === false) {
			throw new \RuntimeException('Could not create the query log');
		}
		$this->config->setSystemValue(self::LOG_KEY, $log);
		try {
			$result = $run();
		} finally {
			$this->config->deleteSystemValue(self::LOG_KEY);
		}
		$lines = file($log);
		if ($lines === false) {
			throw new \RuntimeException("Could not read the query log $log");
		}
		return [$result, count($lines)];
	}
}
