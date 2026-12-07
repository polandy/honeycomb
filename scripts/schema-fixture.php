<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

// Writes the live honeycomb schema as a fixture to the file in argument 2; run by scripts/schema-fixture.sh inside a Nextcloud container.
require_once '/var/www/html/lib/base.php';
require_once $argv[1];

file_put_contents($argv[2], json_encode(OCA\Honeycomb\DbTests\SchemaSnapshot::live(), JSON_PRETTY_PRINT) . "\n");
