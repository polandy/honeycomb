<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

/** @var array{script: string, admin: bool, protectOriginals: bool, permanentDelete: bool, clientErrorLog: bool, version: string, nextcloudVersion: string} $_ */
\OCP\Util::addScript('honeycomb', $_['script']);
?>
<div id="honeycomb" data-admin="<?php echo $_['admin'] ? 'true' : 'false'; ?>" data-protect-originals="<?php echo $_['protectOriginals'] ? 'true' : 'false'; ?>" data-permanent-delete="<?php echo $_['permanentDelete'] ? 'true' : 'false'; ?>" data-client-error-log="<?php echo $_['clientErrorLog'] ? 'true' : 'false'; ?>" data-version="<?php echo htmlspecialchars($_['version'], ENT_QUOTES); ?>" data-nextcloud-version="<?php echo htmlspecialchars($_['nextcloudVersion'], ENT_QUOTES); ?>"></div>
