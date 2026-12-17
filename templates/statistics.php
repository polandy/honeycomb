<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

/** @var array{script: string, clientErrorLog: bool, version: string, nextcloudVersion: string} $_ */
\OCP\Util::addScript('honeycomb', $_['script']);

?>
<div id="honeycomb-statistics" data-client-error-log="<?php echo $_['clientErrorLog'] ? 'true' : 'false'; ?>" data-version="<?php echo htmlspecialchars($_['version'], ENT_QUOTES); ?>" data-nextcloud-version="<?php echo htmlspecialchars($_['nextcloudVersion'], ENT_QUOTES); ?>"></div>
