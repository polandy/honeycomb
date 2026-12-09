<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

/** None of the requested files is a photo or sidecar the user may read (DOWNLOAD-001.6). */
final class NothingToDownloadException extends \RuntimeException {
}
