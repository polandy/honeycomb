<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Export;

/** The name of the copy is not one every storage can hold (EDIT-008.6). */
final class InvalidExportNameException extends \RuntimeException {
}
