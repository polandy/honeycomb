<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

use OCP\Files\AlreadyExistsException;
use OCP\Files\NotEnoughSpaceException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Lock\LockedException;

/** Why a file of a copy was not copied, or its copy not undone (MOVE-006). */
enum CopyFileReason: string {
	case NotFound = 'notFound';
	case Changed = 'changed';
	case Exists = 'exists';
	case Source = 'source';
	case NotPermitted = 'notPermitted';
	case Locked = 'locked';
	case NoTrashBin = 'noTrashBin';
	case TooLarge = 'tooLarge';
	case Quota = 'quota';
	case Failed = 'failed';
	case Skipped = 'skipped';
	case Nothing = 'nothing';

	/** The reason of a storage failure; anything unknown is `failed`. */
	public static function of(\Throwable $e): self {
		return match (true) {
			$e instanceof AlreadyExistsException => self::Exists,
			$e instanceof NotFoundException => self::NotFound,
			$e instanceof NotPermittedException => self::NotPermitted,
			$e instanceof LockedException => self::Locked,
			$e instanceof NotEnoughSpaceException => self::Quota,
			default => self::Failed,
		};
	}
}
