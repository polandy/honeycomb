<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The hold of one worker on a server run; a worker that died lets go when it runs out (ADR 0099, ADR 0129). */
final readonly class WorkerLease {
	/** How long a worker holds the run after its last saved chunk. */
	public const int SECONDS = 300;

	public function __construct(
		public string $token,
		public int $until,
	) {
	}

	/** The hold of the worker `$token` taken or renewed at `$now`. */
	public static function from(string $token, int $now): self {
		return new self($token, $now + self::SECONDS);
	}

	/** Whether the worker `$token` has the hold. */
	public function heldBy(string $token): bool {
		return $this->token === $token;
	}

	/** Whether the hold still counts at `$now`. */
	public function openAt(int $now): bool {
		return $this->until > $now;
	}

	/** @return array{token: string, until: int} the stored form */
	public function toArray(): array {
		return ['token' => $this->token, 'until' => $this->until];
	}

	/**
	 * The hold from its stored form, null for none.
	 * @throws \UnexpectedValueException for anything that is no stored hold
	 */
	public static function fromStored(mixed $lease): ?self {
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
		return new self($token, $until);
	}
}
