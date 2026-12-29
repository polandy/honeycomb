<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** Tells screenshots and messenger images from photos by one table of rules, the first match winning (IMMICH-006, ADR 0077). */
final class KindClassifier {
	/** @var list<KindRule> */
	private array $rules;

	/** @param ?list<KindRule> $rules the table, honeycomb's own by default */
	public function __construct(?array $rules = null) {
		$this->rules = $rules ?? self::table();
	}

	/**
	 * The classifier table; the screenshot rows stand first, as a screenshot wins over a messenger image.
	 * @return list<KindRule>
	 */
	public static function table(): array {
		return [
			new KindRule('screenshot-name', AssetKind::Screenshot, '/^(Screenshot|Screen Shot|Bildschirmfoto)/i', false),
			new KindRule('png-without-camera', AssetKind::Screenshot, '/\.png$/i', true),
			new KindRule('whatsapp-name', AssetKind::Messenger, '/^IMG-\d{8}-WA\d/i', true),
			new KindRule('signal-name', AssetKind::Messenger, '/^signal-/i', true),
			new KindRule('facebook-name', AssetKind::Messenger, '/^FB_IMG_/i', true),
			new KindRule('telegram-name', AssetKind::Messenger, '/^photo_.*@/i', true),
			new KindRule('messenger-name', AssetKind::Messenger, '/^received_/i', true),
		];
	}

	/** The rule that classifies the asset, or null; a video or a live photo is never classified. */
	public function ruleFor(AssetFacets $asset): ?KindRule {
		if ($asset->kind !== AssetKind::Photo) {
			return null;
		}
		foreach ($this->rules as $rule) {
			if ($rule->matches($asset->name, $asset->hasCamera)) {
				return $rule;
			}
		}
		return null;
	}
}
