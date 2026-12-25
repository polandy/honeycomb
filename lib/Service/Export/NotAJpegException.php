<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Export;

/** The uploaded bytes do not start like a JPEG (EDIT-008.14). */
final class NotAJpegException extends \RuntimeException {
}
