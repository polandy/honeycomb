<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Flag;

/** One asset's change of a write, as the write plan made it, with the rating Immich holds afterwards, for a rating kept from Immich its `updatedAt`, and whether a restore unflags a reject (IMMICH-004.19, .29, .34). */
final readonly class AssetChange {
	private const array KEYS = ['assetId', 'immichRating', 'trash', 'restore', 'archived', 'favorite', 'rating', 'keptUpdatedAt', 'unflag'];
	private const array REQUIRED = ['assetId', 'immichRating'];
	private const int MIN_RATING = -1;
	private const int MAX_RATING = 5;
	/** Immich 3 takes no rating 0; none is null. */
	private const int NO_RATING = 0;
	private const string ARCHIVE = 'archive';

	/** @param array<string, bool|int|string|null> $fields the `PUT /assets/{id}` body, empty when nothing is set */
	private function __construct(
		public string $assetId,
		public bool $trash,
		public bool $restore,
		public array $fields,
		public ?int $immichRating,
		public ?string $keptUpdatedAt,
		public bool $unflag,
	) {
	}

	/** One change of a write's body; anything malformed, or a trash beside another change, is a bad request. */
	public static function fromRequest(mixed $raw): self {
		if (!is_array($raw) || array_diff(array_keys($raw), self::KEYS) !== [] || array_diff(self::REQUIRED, array_keys($raw)) !== []) {
			throw self::malformed();
		}
		$assetId = $raw['assetId'];
		/** @var mixed $immichRating */
		$immichRating = $raw['immichRating'];
		if (!is_string($assetId) || preg_match(AssetDecision::ASSET_ID, $assetId) !== 1 || !self::isRating($immichRating)
			|| (array_key_exists('trash', $raw) && ($raw['trash'] !== true || count($raw) !== count(self::REQUIRED) + 1))
			|| (array_key_exists('restore', $raw) && $raw['restore'] !== true)
			|| (array_key_exists('unflag', $raw) && ($raw['unflag'] !== true || !array_key_exists('restore', $raw)))
			|| (array_key_exists('rating', $raw) && $raw['rating'] !== $immichRating)
			|| (array_key_exists('keptUpdatedAt', $raw) && (array_key_exists('rating', $raw) || !self::isTime($raw['keptUpdatedAt'])))) {
			throw self::malformed();
		}
		/** @var ?string $kept checked a time above */
		$kept = $raw['keptUpdatedAt'] ?? null;
		/** @var ?int $immichRating */
		return new self($assetId, isset($raw['trash']), isset($raw['restore']), self::fields($raw), $immichRating, $kept, isset($raw['unflag']));
	}

	/** Whether a field or the restore says what the saved decision does not: a favourite for a pick only, an archive for a reject only (an unflagging restore may un-archive it), a rating of the decision's or −1 for a reject (IMMICH-004.39). */
	public function contradicts(Flag $flag, int $rating): bool {
		$archive = $this->fields['visibility'] ?? null;
		return (($this->fields['isFavorite'] ?? null) === ($flag !== Flag::Picked))
			|| ($archive !== null && !$this->unflag && ($archive === self::ARCHIVE) !== ($flag === Flag::Rejected))
			|| (array_key_exists('rating', $this->fields) && !self::ratingFits($this->fields['rating'], $flag, $rating))
			|| ($this->restore && !$this->unflag && $flag === Flag::Rejected);
	}

	private static function ratingFits(mixed $field, Flag $flag, int $rating): bool {
		return $field === ($rating === self::NO_RATING ? null : $rating) || ($field === self::MIN_RATING && $flag === Flag::Rejected);
	}

	/**
	 * The Immich fields of the change.
	 * @param array<array-key, mixed> $raw
	 * @return array<string, bool|int|string|null>
	 */
	private static function fields(array $raw): array {
		$fields = [];
		foreach (['favorite' => 'isFavorite', 'archived' => 'visibility'] as $key => $field) {
			if (array_key_exists($key, $raw)) {
				$value = $raw[$key];
				if (!is_bool($value)) {
					throw self::malformed();
				}
				$fields[$field] = $key === 'archived' ? ($value ? self::ARCHIVE : 'timeline') : $value;
			}
		}
		if (array_key_exists('rating', $raw)) {
			/** @var ?int $rating checked equal to the Immich rating */
			$rating = $raw['rating'];
			$fields['rating'] = $rating;
		}
		return $fields;
	}

	/** A rating Immich takes: −1 to 5 without 0, or null for none. */
	private static function isRating(mixed $rating): bool {
		return $rating === null || (is_int($rating) && $rating >= self::MIN_RATING && $rating <= self::MAX_RATING && $rating !== self::NO_RATING);
	}

	/** An Immich time of 1 to 32 characters. */
	private static function isTime(mixed $time): bool {
		return is_string($time) && $time !== '' && strlen($time) <= AssetDecision::TIME_LENGTH;
	}

	private static function malformed(): ImmichException {
		return new ImmichException(ImmichError::Request);
	}
}
