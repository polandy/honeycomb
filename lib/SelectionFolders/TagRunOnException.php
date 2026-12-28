<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A tag run is on, so neither a scan nor a change of a folder's tag may start (SELFOLDERS-004.18). */
final class TagRunOnException extends \RuntimeException {
}
