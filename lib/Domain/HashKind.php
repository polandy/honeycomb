<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The kind of hash a run takes of a file, which a failure is recorded for (ADR 0111). */
enum HashKind: string {
	/** The SHA-256 of the file's bytes. */
	case Content = 'content';
	/** The method 1 visual hash of the file's small preview. */
	case Visual = 'visual';
}
