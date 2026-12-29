<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The library holds more files than one reading ahead may hold at once (SELFOLDERS-002.45). */
final class LibraryTooLargeException extends \RuntimeException {
}
