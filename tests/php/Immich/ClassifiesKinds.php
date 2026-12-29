<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ClassificationState;
use OCA\Honeycomb\Immich\ClassificationStates;
use OCA\Honeycomb\Immich\ClassifiedAsset;
use OCA\Honeycomb\Immich\ClassifiedKinds;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\KindClassifier;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;

/** A connection's classified kinds for a listing or counts test: not available until `classified()` finishes the first pass. */
trait ClassifiesKinds {
	use FakeUserConfigValues;

	private ?FakeClassificationStore $kindStore = null;

	private function kindStore(): FakeClassificationStore {
		return $this->kindStore ??= new FakeClassificationStore();
	}

	private function classifiedKinds(): ClassifiedKinds {
		return new ClassifiedKinds(new ClassificationStates($this->userConfig()), $this->kindStore(), new KindClassifier());
	}

	/**
	 * Finishes a pass of the user's one connection with only these assets in the table.
	 * @param list<ClassifiedAsset> $assets
	 */
	private function classified(Connection $connection, array $assets): void {
		$this->kindStore()->forgetUser($connection->user);
		$this->kindStore()->record($connection->user, $connection->id, $assets, 1);
		(new ClassificationStates($this->userConfig()))->put($connection, new ClassificationState(finishedPass: 1, fullPass: 1, assets: count($assets)));
	}

	private static function classifiedAsset(string $id, int $takenAt, AssetKind $kind = AssetKind::Photo, ?string $rule = null, ?string $model = null): ClassifiedAsset {
		return new ClassifiedAsset($id, $takenAt, $model, $kind, $rule, '2026-11-19T08:00:00.000Z');
	}
}
