<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** A file's part of its photo, as the client paired it (LISTING-002). */
enum CopyFileKind: string {
	case Raw = 'raw';
	case Rendered = 'rendered';
	case Sidecar = 'sidecar';
}
