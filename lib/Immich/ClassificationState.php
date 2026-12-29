<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** Where a connection's classification stands: the last finished pass, and the open one with its place (IMMICH-006). */
final readonly class ClassificationState {
	private const array NUMBERS = ['finished', 'full', 'open', 'since', 'from'];

	/**
	 * @param ?int $finishedPass the start of the last finished pass, null before the first
	 * @param ?int $fullPass the start of the last finished pass over the whole library
	 * @param int $assets how many visible assets the last finished pass left in the table
	 * @param bool $recheck whether the table and Immich disagreed, so the next pass reads the whole library
	 * @param ?int $openPass the start of the pass under way, null between passes
	 * @param ?int $since the open pass asks only for assets changed since then, null for the whole library
	 * @param ?int $from the capture time the open pass has reached, in seconds; null before its first page
	 * @param ?string $cursor Immich's cursor from that time on, only while one second fills more than a page
	 */
	public function __construct(
		public ?int $finishedPass = null,
		public ?int $fullPass = null,
		public int $assets = 0,
		public bool $recheck = false,
		public ?int $openPass = null,
		public ?int $since = null,
		public ?int $from = null,
		public ?string $cursor = null,
	) {
	}

	/** The state with a pass opened at its first page. */
	public function opened(int $now, ?int $since): self {
		return new self($this->finishedPass, $this->fullPass, $this->assets, $this->recheck, $now, $since);
	}

	/** The state after a page whose last asset was taken at the time, with Immich's cursor behind that page. */
	public function after(int $takenAt, string $cursor): self {
		$reached = $this->from === null || $takenAt > $this->from;
		return $this->reaching($reached ? $takenAt : $this->from, $reached ? null : $cursor);
	}

	/** The state without Immich's cursor, which it may no longer take; the open pass goes on from its capture time. */
	public function withoutCursor(): self {
		return $this->reaching($this->from, null);
	}

	private function reaching(?int $from, ?string $cursor): self {
		return new self($this->finishedPass, $this->fullPass, $this->assets, $this->recheck, $this->openPass, $this->since, $from, $cursor);
	}

	/** The state with the open pass finished. */
	public function finished(int $assets, bool $recheck): self {
		return new self($this->openPass, $this->since === null ? $this->openPass : $this->fullPass, $assets, $recheck);
	}

	/** The stored form. */
	public function toJson(): string {
		return json_encode(['finished' => $this->finishedPass, 'full' => $this->fullPass, 'assets' => $this->assets, 'recheck' => $this->recheck, 'open' => $this->openPass, 'since' => $this->since, 'from' => $this->from, 'cursor' => $this->cursor], JSON_THROW_ON_ERROR);
	}

	/** The state a stored form holds; anything else is no state, so the classification starts over. */
	public static function fromJson(string $json): self {
		/** @var mixed $raw */
		$raw = json_decode($json, true);
		if (!is_array($raw) || !is_int($raw['assets'] ?? null) || !is_bool($raw['recheck'] ?? null)) {
			return new self();
		}
		$numbers = [];
		foreach (self::NUMBERS as $key) {
			$number = $raw[$key] ?? null;
			if ($number !== null && !is_int($number)) {
				return new self();
			}
			$numbers[$key] = $number;
		}
		/** @var mixed $cursor */
		$cursor = $raw['cursor'] ?? null;
		return $cursor === null || is_string($cursor)
			? new self($numbers['finished'], $numbers['full'], $raw['assets'], $raw['recheck'], $numbers['open'], $numbers['since'], $numbers['from'], $cursor)
			: new self();
	}
}
