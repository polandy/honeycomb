<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

/** A listing reached more files than one request can hold. */
final class ListingTooLargeException extends \RuntimeException {
}
