<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The folder holds a file or folder, hidden ones included; nothing was touched (SELFOLDERS-006.8). */
final class FolderNotEmptyException extends \RuntimeException {
}
