<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** Where a copy job stands (MOVE-006). */
enum CopyJobState: string {
	case Running = 'running';
	case Stopping = 'stopping';
	case Stopped = 'stopped';
	case Done = 'done';
	case Failed = 'failed';
	case Undoing = 'undoing';
	case Undone = 'undone';

	/** Whether the job runner still has work: copying, stopping or undoing. */
	public function isOpen(): bool {
		return in_array($this, [self::Running, self::Stopping, self::Undoing], true);
	}

	/** Whether *Undo* may start: the copy has ended. */
	public function canUndo(): bool {
		return in_array($this, [self::Done, self::Stopped, self::Failed], true);
	}
}
