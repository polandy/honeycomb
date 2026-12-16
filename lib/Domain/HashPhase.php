<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The phases of the library hashing, in the order they run (ADR 0097). */
enum HashPhase: string {
	/** The SHA-256 of files that share their size with another. */
	case Content = 'content';
	/** The visual hash of rendered photos. */
	case Rendered = 'rendered';
	/** The visual hash of RAWs without a rendered file beside them. */
	case Raw = 'raw';

	/** The kind of hash the phase takes. */
	public function kind(): HashKind {
		return $this === self::Content ? HashKind::Content : HashKind::Visual;
	}

	/** The phase after this one, null after the last. */
	public function next(): ?self {
		return match ($this) {
			self::Content => self::Rendered,
			self::Rendered => self::Raw,
			self::Raw => null,
		};
	}
}
