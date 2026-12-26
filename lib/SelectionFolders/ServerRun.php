<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\WorkerLease;

/** One user's server run of a kind: its state, a Pause or Stop not held yet and its worker; the work's own place is kept by the work (ADR 0129). */
final readonly class ServerRun {
	/** Chunks that break in a row before the run ends. */
	private const int MAX_FAILURES = 3;

	/**
	 * @param string $id what the run works on, empty while its start still prepares it
	 * @param ?RunState $asked `Paused` or `Stopped`, which holds after the chunk in flight
	 * @param int $failures the chunks that broke since the last saved one
	 */
	public function __construct(
		public string $kind,
		public string $id,
		public RunState $state,
		public ?RunState $asked = null,
		public int $failures = 0,
		public ?WorkerLease $lease = null,
	) {
	}

	/** Whether the run is on: working or paused. */
	public function isOn(): bool {
		return $this->state === RunState::Running || $this->state === RunState::Paused;
	}

	/** Whether the worker `$token` holds the run. */
	public function heldBy(string $token): bool {
		return $this->lease?->heldBy($token) === true;
	}

	/** Whether a start left it unprepared and its worker is gone at `$now`. */
	public function isAbandoned(int $now): bool {
		return $this->id === '' && $this->lease?->openAt($now) !== true;
	}

	/** The state a user sees: `pausing` and `stopping` until the chunk in flight ends. */
	public function shown(): string {
		return match ($this->asked) {
			RunState::Paused => 'pausing',
			RunState::Stopped => 'stopping',
			default => $this->state->value,
		};
	}

	/** The run with Pause or Stop asked for; it holds at once when no worker has the run at `$now`. An ended run stays, and a Stop is not taken back by a Pause. */
	public function asking(RunState $asked, int $now): self {
		if (!$this->isOn() || $this->asked === RunState::Stopped) {
			return $this;
		}
		return $this->lease?->openAt($now) === true ? $this->with($this->state, $asked, $this->failures, $this->lease) : $this->with($asked);
	}

	/** The run going on from a pause, a pause not held yet or a failure; any other stays. */
	public function resumed(): self {
		return match (true) {
			$this->state === RunState::Paused, $this->state === RunState::Failed => $this->with(RunState::Running),
			$this->asked === RunState::Paused => $this->with($this->state, null, $this->failures, $this->lease),
			default => $this,
		};
	}

	/** The run as the worker of `$lease` takes it at `$now`: held by it, or ended or paused when that is due; the same run when it has no work or another worker. */
	public function claimed(WorkerLease $lease, int $now): self {
		if ($this->state !== RunState::Running || $this->lease?->openAt($now) === true) {
			return $this;
		}
		if ($this->asked !== null) {
			return $this->with($this->asked);
		}
		$run = $this->lease === null ? $this : $this->broken();
		return $run->state === RunState::Running ? $run->with(RunState::Running, null, $run->failures, $lease) : $run;
	}

	/** The run after a saved chunk: done, held by a Pause or Stop, or going on under the renewed `$lease`. */
	public function worked(bool $finished, WorkerLease $lease): self {
		return match (true) {
			$finished => $this->with(RunState::Done),
			$this->asked !== null => $this->with($this->asked),
			default => $this->with(RunState::Running, null, 0, $lease),
		};
	}

	/** The run after a chunk that broke or whose worker died: let go, and failed after the third in a row. */
	public function broken(): self {
		$failures = $this->failures + 1;
		return $this->with($this->asked ?? ($failures >= self::MAX_FAILURES ? RunState::Failed : RunState::Running), null, $failures);
	}

	/** The run its worker lets go, which holds a Pause or Stop asked for meanwhile. */
	public function released(): self {
		return $this->with($this->asked ?? $this->state, null, $this->failures);
	}

	/** The run of what its start prepared. */
	public function named(string $id): self {
		return new self($this->kind, $id, $this->state, $this->asked, $this->failures, $this->lease);
	}

	private function with(RunState $state, ?RunState $asked = null, int $failures = 0, ?WorkerLease $lease = null): self {
		return new self($this->kind, $this->id, $state, $asked, $failures, $lease);
	}
}
