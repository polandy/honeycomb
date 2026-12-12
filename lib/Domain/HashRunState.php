<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The state of the server hash run of one folder of a user, as it is stored and shown (SERIES-011). */
final readonly class HashRunState {
	/** The reason of a run that broke off; it goes on from its cursor. */
	public const string ERROR = 'error';

	/** @param list<string> $failedPaths */
	public function __construct(
		public string $path,
		public HashRunStatus $status,
		public string $cursor = '',
		public int $found = 0,
		public int $hashed = 0,
		public int $failed = 0,
		public bool $listed = false,
		public ?string $reason = null,
		public array $failedPaths = [],
		public ?string $startEtag = null,
		public int $updatedAt = 0,
	) {
	}

	/** A new pass of `$path` from its beginning, over the folder at `$etag`. */
	public static function started(string $path, string $etag, int $now): self {
		return new self($path, HashRunStatus::Running, startEtag: $etag, updatedAt: $now);
	}

	/** Whether the next run goes on from the cursor instead of starting a new pass. */
	public function goesOn(): bool {
		return $this->status === HashRunStatus::Running || ($this->status === HashRunStatus::Failed && $this->reason === self::ERROR);
	}

	/**
	 * The state after a saved page: its photos counted, its cursor taken, done once no page follows.
	 * @param list<string> $failedPaths the paths of the page's failed photos
	 */
	public function afterPage(int $found, int $hashed, array $failedPaths, ?string $next, int $limit, int $now): self {
		return new self(
			$this->path,
			$next === null ? HashRunStatus::Done : HashRunStatus::Running,
			$next ?? '',
			$this->found + $found,
			$this->hashed + $hashed,
			$this->failed + count($failedPaths),
			$next === null,
			null,
			array_slice([...$this->failedPaths, ...$failedPaths], 0, $limit),
			$this->startEtag,
			$now,
		);
	}

	/** The state as failed for `$reason`, the cursor and counts kept. */
	public function failedBecause(string $reason, int $now): self {
		return new self($this->path, HashRunStatus::Failed, $this->cursor, $this->found, $this->hashed, $this->failed, $this->listed, $reason, $this->failedPaths, $this->startEtag, $now);
	}

	/**
	 * What the browser gets (SERIES-011.10); the cursor and the etag stay on the server.
	 * @return array{path: string, status: string, found: int, hashed: int, failed: int, listed: bool, reason: ?string, failedPaths: list<string>, updatedAt: int}
	 */
	public function toApi(): array {
		return [
			'path' => $this->path,
			'status' => $this->status->value,
			'found' => $this->found,
			'hashed' => $this->hashed,
			'failed' => $this->failed,
			'listed' => $this->listed,
			'reason' => $this->reason,
			'failedPaths' => $this->failedPaths,
			'updatedAt' => $this->updatedAt,
		];
	}

	/** The state as stored. */
	public function toJson(): string {
		return json_encode($this->toApi() + ['cursor' => $this->cursor, 'startEtag' => $this->startEtag], JSON_THROW_ON_ERROR);
	}

	/** The stored state, or null for a value that is not one. */
	public static function fromJson(string $json): ?self {
		$value = json_decode($json, true);
		if (!is_array($value)) {
			return null;
		}
		/** @var mixed $path */
		$path = $value['path'] ?? null;
		/** @var mixed $name */
		$name = $value['status'] ?? null;
		$status = is_string($name) ? HashRunStatus::tryFrom($name) : null;
		/** @var mixed $cursor */
		$cursor = $value['cursor'] ?? null;
		/** @var mixed $listed */
		$listed = $value['listed'] ?? null;
		/** @var mixed $reason */
		$reason = $value['reason'] ?? null;
		/** @var mixed $startEtag */
		$startEtag = $value['startEtag'] ?? null;
		$paths = self::strings($value['failedPaths'] ?? null);
		$counts = [];
		foreach (['found', 'hashed', 'failed', 'updatedAt'] as $key) {
			/** @var mixed $count */
			$count = $value[$key] ?? null;
			if (!is_int($count)) {
				return null;
			}
			$counts[] = $count;
		}
		if (!is_string($path) || $status === null || !is_string($cursor) || !is_bool($listed) || $paths === null
			|| !($reason === null || is_string($reason)) || !($startEtag === null || is_string($startEtag))) {
			return null;
		}
		return new self($path, $status, $cursor, $counts[0], $counts[1], $counts[2], $listed, $reason, $paths, $startEtag, $counts[3]);
	}

	/**
	 * A list of strings, or null for anything else.
	 * @return ?list<string>
	 */
	private static function strings(mixed $value): ?array {
		if (!is_array($value) || !array_is_list($value)) {
			return null;
		}
		$strings = [];
		/** @var mixed $item */
		foreach ($value as $item) {
			if (!is_string($item)) {
				return null;
			}
			$strings[] = $item;
		}
		return $strings;
	}
}
