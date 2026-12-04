<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

// The stub Immich's memory across requests: what was trashed, archived or favourited, and the error it answers with.

/** The stub's answers while an error mode is on: Immich's rate limit, a server failure, or a late answer. */
const ERROR_MODES = ['429', '5xx', 'slow'];
/** How long the `slow` mode waits, longer than the client's 30 s timeout. */
const SLOW_SECONDS = 35;
const RETRY_AFTER_SECONDS = 1;

/**
 * The state file of this stub instance, one per port.
 * @return string
 */
function stateFile(): string {
	return sys_get_temp_dir() . '/honeycomb-immich-stub-' . (string)($_SERVER['SERVER_PORT'] ?? '0') . '.json';
}

/**
 * The state, changed by the closure under a lock, which gets the state and returns the new one.
 * @param \Closure(array<string, mixed>): array<string, mixed> $change
 * @return array<string, mixed>
 */
function stateChange(\Closure $change): array {
	$handle = fopen(stateFile(), 'c+');
	if ($handle === false || !flock($handle, LOCK_EX)) {
		throw new RuntimeException('The stub state cannot be locked');
	}
	$stored = json_decode((string)stream_get_contents($handle), true);
	/** @var array<string, mixed> $state */
	$state = $change(is_array($stored) ? $stored : []);
	ftruncate($handle, 0);
	rewind($handle);
	fwrite($handle, json_encode($state, JSON_THROW_ON_ERROR));
	flock($handle, LOCK_UN);
	fclose($handle);
	return $state;
}

/**
 * The state as it is now.
 * @return array<string, mixed>
 */
function stateRead(): array {
	$stored = is_file(stateFile()) ? json_decode((string)file_get_contents(stateFile()), true) : null;
	/** @var array<string, mixed> */
	return is_array($stored) ? $stored : [];
}

/**
 * Whether the upload at the index is in the state's list.
 * @param array<string, mixed> $state
 */
function stateHas(array $state, string $list, int $index): bool {
	return in_array($index, (array)($state[$list] ?? []), true);
}

/**
 * The state with the index added to or removed from the list.
 * @param array<string, mixed> $state
 * @return array<string, mixed>
 */
function stateSet(array $state, string $list, int $index, bool $on): array {
	$others = array_values(array_filter((array)($state[$list] ?? []), static fn (mixed $held): bool => $held !== $index));
	$state[$list] = $on ? [...$others, $index] : $others;
	return $state;
}

/**
 * The answer of the error mode that is on, else null.
 * @param array<string, mixed> $state
 */
function stateError(array $state): ?StubAnswer {
	return match ($state['error'] ?? null) {
		'429' => new StubAnswer(429, 'application/json', json_encode(['message' => 'ThrottlerException: Too Many Requests', 'statusCode' => 429, 'error' => 'Too Many Requests'], JSON_THROW_ON_ERROR), ['Retry-After' => (string)RETRY_AFTER_SECONDS]),
		'5xx' => StubAnswer::json(['message' => 'Internal server error', 'statusCode' => 500, 'error' => 'Internal Server Error'], 500),
		'slow' => (static function (): ?StubAnswer {
			sleep(SLOW_SECONDS);
			return null;
		})(),
		default => null,
	};
}

/**
 * The control route `/__stub/state`: GET reads, POST sets `error` (one of ERROR_MODES, or null), `albums` (upload indexes in a shared album) or `reset`.
 * Returns whether the request was one.
 */
function stateControl(): bool {
	$path = (string)parse_url((string)$_SERVER['REQUEST_URI'], PHP_URL_PATH);
	if ($path !== '/__stub/state') {
		return false;
	}
	if ($_SERVER['REQUEST_METHOD'] === 'POST') {
		$body = stubBody();
		$error = $body['error'] ?? null;
		if ($error !== null && !in_array($error, ERROR_MODES, true)) {
			stubSend(StubAnswer::json(['message' => 'Unknown error mode'], 400));
			return true;
		}
		stateChange(static fn (array $state): array => ($body['reset'] ?? false) === true ? [] : array_merge($state, array_intersect_key($body, ['error' => 1, 'albums' => 1])));
	}
	stubSend(StubAnswer::json(stateRead() ?: new stdClass()));
	return true;
}
