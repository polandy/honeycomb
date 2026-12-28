<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A scan is on, so no tag run may start (SELFOLDERS-004.18). */
final class ScanOnException extends \RuntimeException {
}
