<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Immich\ImmichError;

/** Why a picture stays in Immich; the values are the wire form (IMMICH-009). */
enum RemovalReason: string {
	/** No verified copy is recorded for the picture, or not for every member. */
	case NotCopied = 'notCopied';
	/** The copy in Nextcloud has another size or SHA-1 than recorded. */
	case Changed = 'changed';
	/** The copy is no longer in the user's files. */
	case Missing = 'missing';
	case Gone = 'gone';
	case NoAnswer = 'noAnswer';
	/** The key lacks `asset.delete`. */
	case Scope = 'scope';
	case Failed = 'failed';

	/** The reason of a trash call Immich refused or did not answer. */
	public static function ofImmich(ImmichError $error): self {
		return match ($error) {
			ImmichError::UnknownAsset => self::Gone,
			ImmichError::Unreachable, ImmichError::Busy => self::NoAnswer,
			ImmichError::Scope => self::Scope,
			default => self::Failed,
		};
	}
}
