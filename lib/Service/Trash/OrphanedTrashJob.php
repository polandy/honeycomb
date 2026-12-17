<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

/**
 * The state of one user's move of confirmed orphaned sidecars to the trash bin: the list, each answer so far, a Stop and the end (XMP-009.25, ADR 0099).
 * @psalm-type Sidecar = array{fileId: int, etag: string, path: string, size: int}
 * @psalm-type Lease = array{token: string, until: int}
 * @psalm-type View = array{path: string, state: string, total: int, answered: int, trashed: int, freed: int, reason?: ?string, skipped?: list<array{fileId: int, etag: string, path: string, size: int, result: string}>, left?: list<Sidecar>}
 */
final class OrphanedTrashJob {
	/** The end of a job whose every sidecar has an answer. */
	public const string DONE = 'done';
	/** The end of a job the user stopped. */
	public const string STOPPED = 'stopped';
	/** The end of a job the server could not go on with, its reason in `reason`. */
	public const string FAILED = 'failed';
	private const int VERSION = 1;

	/**
	 * @param list<Sidecar> $sidecars
	 * @param array<int, string> $results the answer per file id, a `TrashResult` value
	 * @param ?Lease $lease the worker that runs the job until `until`
	 */
	public function __construct(
		public readonly string $path,
		public readonly array $sidecars,
		public readonly array $results = [],
		public readonly bool $stop = false,
		public readonly ?string $end = null,
		public readonly ?string $reason = null,
		public readonly ?array $lease = null,
	) {
	}

	/** Whether the job will move nothing more. */
	public function ended(): bool {
		return $this->end !== null;
	}

	/** Whether a worker other than `$token` holds the job at `$now`. */
	public function heldByOther(string $token, int $now): bool {
		return $this->lease !== null && $this->lease['token'] !== $token && $this->lease['until'] > $now;
	}

	/** Whether `$token` holds the job. */
	public function heldBy(string $token): bool {
		return $this->lease !== null && $this->lease['token'] === $token;
	}

	/**
	 * The next sidecars without an answer, at most `$count`, in the order confirmed.
	 * @return list<array{fileId: int, etag: string}>
	 */
	public function pending(int $count): array {
		$pending = [];
		foreach ($this->sidecars as $sidecar) {
			if (!isset($this->results[$sidecar['fileId']])) {
				$pending[] = ['fileId' => $sidecar['fileId'], 'etag' => $sidecar['etag']];
				if (count($pending) === $count) {
					break;
				}
			}
		}
		return $pending;
	}

	/**
	 * The job with these answers added; it ends `done` once every sidecar has one, or `stopped` after a Stop.
	 * @param list<array{fileId: int, result: TrashResult}> $answers
	 */
	public function answered(array $answers): self {
		$results = $this->results;
		foreach ($answers as $answer) {
			$results[$answer['fileId']] = $answer['result']->value;
		}
		$job = new self($this->path, $this->sidecars, $results, $this->stop, $this->end, $this->reason, $this->lease);
		if ($job->ended()) {
			return $job;
		}
		return $job->stop ? $job->ending(self::STOPPED) : ($job->pending(1) === [] ? $job->ending(self::DONE) : $job);
	}

	/**
	 * The job with a later part of its start added, each sidecar once, a Stop kept, and a job that ended done going on (XMP-009.25).
	 * @param list<Sidecar> $sidecars
	 */
	public function extended(array $sidecars): self {
		$held = array_flip(array_column($this->sidecars, 'fileId'));
		$fresh = array_values(array_filter($sidecars, static fn (array $sidecar): bool => !isset($held[$sidecar['fileId']])));
		$reopen = $this->end === self::DONE && $fresh !== [];
		return new self($this->path, [...$this->sidecars, ...$fresh], $this->results, $this->stop, $reopen ? null : $this->end, $reopen ? null : $this->reason, $this->lease);
	}

	/** The job ended with `$end`, its lease let go. */
	public function ending(string $end, ?string $reason = null): self {
		return new self($this->path, $this->sidecars, $this->results, $this->stop, $end, $reason, null);
	}

	/** The job with a Stop asked for; one no worker holds at `$now` ends `stopped` at once. */
	public function stopping(int $now): self {
		$job = new self($this->path, $this->sidecars, $this->results, true, $this->end, $this->reason, $this->lease);
		return $job->ended() || ($job->lease !== null && $job->lease['until'] > $now) ? $job : $job->ending(self::STOPPED);
	}

	/**
	 * The job held by `$lease`, or let go with null.
	 * @param ?Lease $lease
	 */
	public function leased(?array $lease): self {
		return new self($this->path, $this->sidecars, $this->results, $this->stop, $this->end, $this->reason, $lease);
	}

	/**
	 * What the page shows: the counts while it runs, and at the end each skipped sidecar with its reason and those left without an answer.
	 * @return View
	 */
	public function view(): array {
		$trashed = 0;
		$freed = 0;
		$skipped = [];
		$left = [];
		foreach ($this->sidecars as $sidecar) {
			$result = $this->results[$sidecar['fileId']] ?? null;
			if ($result === TrashResult::Trashed->value) {
				$trashed++;
				$freed += $sidecar['size'];
			} elseif ($result !== null) {
				$skipped[] = $sidecar + ['result' => $result];
			} else {
				$left[] = $sidecar;
			}
		}
		$view = ['path' => $this->path, 'state' => $this->end ?? ($this->stop ? 'stopping' : 'running'), 'total' => count($this->sidecars), 'answered' => count($this->results), 'trashed' => $trashed, 'freed' => $freed];
		return $this->ended() ? $view + ['reason' => $this->reason, 'skipped' => $skipped, 'left' => $left] : $view;
	}

	/** @return array<string, mixed> the stored form */
	public function toArray(): array {
		return ['version' => self::VERSION, 'path' => $this->path, 'sidecars' => $this->sidecars, 'results' => $this->results, 'stop' => $this->stop, 'end' => $this->end, 'reason' => $this->reason, 'lease' => $this->lease];
	}

	/**
	 * The job from its stored form.
	 * @param array<array-key, mixed> $stored
	 * @throws \UnexpectedValueException for anything that is no stored job
	 */
	public static function fromArray(array $stored): self {
		$path = $stored['path'] ?? null;
		$sidecars = $stored['sidecars'] ?? null;
		$results = $stored['results'] ?? null;
		$end = $stored['end'] ?? null;
		$reason = $stored['reason'] ?? null;
		/** @var mixed $stop */
		$stop = $stored['stop'] ?? null;
		/** @var mixed $lease */
		$lease = $stored['lease'] ?? null;
		if (($stored['version'] ?? null) !== self::VERSION || !is_string($path) || !is_array($sidecars) || !is_array($results) || !is_bool($stop)
			|| !in_array($end, [null, self::DONE, self::STOPPED, self::FAILED], true) || !($reason === null || is_string($reason))) {
			throw new \UnexpectedValueException('No stored orphaned-sidecar trash job');
		}
		return new self($path, self::sidecarsOf($sidecars), self::resultsOf($results), $stop, $end, $reason, self::leaseOf($lease));
	}

	/**
	 * @param array<array-key, mixed> $sidecars
	 * @return list<Sidecar>
	 */
	private static function sidecarsOf(array $sidecars): array {
		$parsed = [];
		/** @var mixed $sidecar */
		foreach ($sidecars as $sidecar) {
			$sidecar = is_array($sidecar) ? $sidecar : [];
			/** @var mixed $fileId */
			$fileId = $sidecar['fileId'] ?? null;
			/** @var mixed $etag */
			$etag = $sidecar['etag'] ?? null;
			/** @var mixed $path */
			$path = $sidecar['path'] ?? null;
			/** @var mixed $size */
			$size = $sidecar['size'] ?? null;
			if (!is_int($fileId) || !is_string($etag) || !is_string($path) || !is_int($size)) {
				throw new \UnexpectedValueException('A stored sidecar lacks a field');
			}
			$parsed[] = ['fileId' => $fileId, 'etag' => $etag, 'path' => $path, 'size' => $size];
		}
		return $parsed;
	}

	/**
	 * @param array<array-key, mixed> $results
	 * @return array<int, string>
	 */
	private static function resultsOf(array $results): array {
		$parsed = [];
		/** @var mixed $result */
		foreach ($results as $fileId => $result) {
			if (!is_int($fileId) || !is_string($result) || TrashResult::tryFrom($result) === null) {
				throw new \UnexpectedValueException('A stored answer is no trash result');
			}
			$parsed[$fileId] = $result;
		}
		return $parsed;
	}

	/** @return ?Lease */
	private static function leaseOf(mixed $lease): ?array {
		if ($lease === null) {
			return null;
		}
		/** @var mixed $token */
		$token = is_array($lease) ? $lease['token'] ?? null : null;
		/** @var mixed $until */
		$until = is_array($lease) ? $lease['until'] ?? null : null;
		if (!is_string($token) || !is_int($until)) {
			throw new \UnexpectedValueException('A stored lease lacks a field');
		}
		return ['token' => $token, 'until' => $until];
	}
}
