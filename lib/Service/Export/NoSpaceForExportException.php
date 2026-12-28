<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Export;

/** The folder's storage has no room for the copy (EDIT-008.14). */
final class NoSpaceForExportException extends \RuntimeException {
}
