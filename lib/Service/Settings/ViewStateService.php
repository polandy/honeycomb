<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Settings;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\ConnectionsFileShape;
use OCP\Config\IUserConfig;
use OCP\IUser;

/** Keeps each user's view state as one bool per key, one year, the info overlay's state, the last export folder, the seen version and the Immich filters per connection and per album, null while never stored (ADR 0019). */
final class ViewStateService {
	/** The keys of the view state. */
	public const array KEYS = ['info_panel_open', 'gesture_guide_seen', 'series_hint_seen', 'reject_hint_seen', 'xmp_setup_seen'];

	/** The key that holds a year instead of a boolean. */
	public const string YEAR_KEY = 'year_review_hint_closed';

	/** The key that holds the Immich filters per connection id. */
	public const string IMMICH_FILTERS_KEY = 'immich_filters';

	/** The key that holds the Immich filters per `<connectionId>/<albumId>` (IMMICH-005.24). */
	public const string IMMICH_ALBUM_FILTERS_KEY = 'immich_album_filters';

	/** The key that holds the Browse position: the folder, its subfolders and the focused photo (BROWSE-004). */
	public const string BROWSE_POSITION_KEY = 'browse_position';

	/** The key that holds which settings Copy settings carries, a boolean per setting (EDIT-006). */
	public const string EDIT_COPY_SELECTION_KEY = 'edit_copy_selection';

	/** The key that holds what the info overlay shows (EDIT-009). */
	public const string INFO_OVERLAY_KEY = 'info_overlay';

	/** The key that holds the folder of the last export (EDIT-008.15). */
	public const string EXPORT_FOLDER_KEY = 'export_folder';

	/** The key that holds the newest version whose news the user has seen (APP-007). */
	public const string WHATS_NEW_SEEN_KEY = 'whats_new_seen';

	private const array INFO_OVERLAY_STATES = ['off', 'histogram', 'details'];
	private const int FIRST_YEAR = 1970;
	private const int LAST_YEAR = 9999;
	private const int MAX_FILTERS_BYTES = 4096;
	private const int MAX_CONNECTIONS = 50;
	/** The albums whose filters are kept; the one saved longest ago goes first. */
	private const int MAX_ALBUMS = 200;
	private const int MAX_PATH_BYTES = 4096;
	private const int MAX_COPY_SETTINGS = 60;
	private const string VERSION = '/^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/D';
	private const string COPY_SETTING_ID = '/^[a-z][A-Za-z0-9-]{0,39}$/D';

	public function __construct(
		private IUserConfig $config,
	) {
	}

	/**
	 * Every key with its stored boolean, year or word, null for a key never stored.
	 * @return array<string, bool|int|string|object|null>
	 */
	public function get(IUser $user): array {
		$state = [];
		foreach (self::KEYS as $key) {
			$state[$key] = $this->config->hasKey($user->getUID(), Application::APP_ID, $key)
				? $this->config->getValueBool($user->getUID(), Application::APP_ID, $key)
				: null;
		}
		$state[self::YEAR_KEY] = $this->config->hasKey($user->getUID(), Application::APP_ID, self::YEAR_KEY)
			? $this->config->getValueInt($user->getUID(), Application::APP_ID, self::YEAR_KEY)
			: null;
		foreach ([self::IMMICH_FILTERS_KEY, self::IMMICH_ALBUM_FILTERS_KEY, self::BROWSE_POSITION_KEY, self::EDIT_COPY_SELECTION_KEY] as $key) {
			$state[$key] = $this->config->hasKey($user->getUID(), Application::APP_ID, $key)
				// An object, so the filters of a numeric connection id do not answer as a JSON list.
				? (object)$this->config->getValueArray($user->getUID(), Application::APP_ID, $key)
				: null;
		}
		foreach ([self::INFO_OVERLAY_KEY, self::EXPORT_FOLDER_KEY, self::WHATS_NEW_SEEN_KEY] as $key) {
			$state[$key] = $this->config->hasKey($user->getUID(), Application::APP_ID, $key)
				? $this->config->getValueString($user->getUID(), Application::APP_ID, $key)
				: null;
		}
		return $state;
	}

	/**
	 * Stores the keys given and returns the whole view state.
	 * @throws InvalidRequestException for anything but a non-empty object of known keys with boolean values, a year for the year key, Immich filters per connection, a Browse position or null, a copy selection or null, a state of the info overlay, an export folder or null, or a seen version
	 * @return array<string, bool|int|string|object|null>
	 */
	public function save(IUser $user, mixed $viewState): array {
		if (!is_array($viewState) || $viewState === []) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'viewState must be an object with at least one key');
		}
		/** @var array<string, bool|int|string|array<string, mixed>|null> $valid */
		$valid = array_filter($viewState, fn (mixed $value, int|string $key): bool => $this->isValid($key, $value), ARRAY_FILTER_USE_BOTH);
		if (count($valid) !== count($viewState)) {
			throw InvalidRequestException::because(Reason::BadValue, 'viewState takes only ' . implode(', ', self::KEYS) . ', each a boolean, ' . self::YEAR_KEY . ', a year, ' . self::IMMICH_FILTERS_KEY . ', an object of filters per connection, ' . self::IMMICH_ALBUM_FILTERS_KEY . ', an object of filters per connection and album, ' . self::BROWSE_POSITION_KEY . ', a folder path, subfolders and a file id, or null to clear it, ' . self::EDIT_COPY_SELECTION_KEY . ', a boolean per setting, or null to clear it, ' . self::INFO_OVERLAY_KEY . ', one of ' . implode(', ', self::INFO_OVERLAY_STATES) . ', ' . self::EXPORT_FOLDER_KEY . ', a folder path, or null to clear it, and ' . self::WHATS_NEW_SEEN_KEY . ', a version such as 1.2.3');
		}
		$merged = null;
		if (isset($valid[self::IMMICH_FILTERS_KEY])) {
			/** @var array<string, array<mixed>> $filters */
			$filters = $valid[self::IMMICH_FILTERS_KEY];
			$merged = array_replace($this->config->getValueArray($user->getUID(), Application::APP_ID, self::IMMICH_FILTERS_KEY), $filters);
			if (count($merged) > self::MAX_CONNECTIONS) {
				throw InvalidRequestException::because(Reason::TooMany, self::IMMICH_FILTERS_KEY . ' keeps at most ' . self::MAX_CONNECTIONS . ' connections');
			}
			unset($valid[self::IMMICH_FILTERS_KEY]);
		}
		if ($merged !== null) {
			$this->config->setValueArray($user->getUID(), Application::APP_ID, self::IMMICH_FILTERS_KEY, $merged);
		}
		if (isset($valid[self::IMMICH_ALBUM_FILTERS_KEY])) {
			/** @var array<string, array<mixed>> $albums */
			$albums = $valid[self::IMMICH_ALBUM_FILTERS_KEY];
			$this->config->setValueArray($user->getUID(), Application::APP_ID, self::IMMICH_ALBUM_FILTERS_KEY, $this->lastSaved($user, $albums));
			unset($valid[self::IMMICH_ALBUM_FILTERS_KEY]);
		}
		if (array_key_exists(self::BROWSE_POSITION_KEY, $valid)) {
			/** @var array<string, mixed>|null $position */
			$position = $valid[self::BROWSE_POSITION_KEY];
			if ($position === null) {
				$this->config->deleteUserConfig($user->getUID(), Application::APP_ID, self::BROWSE_POSITION_KEY);
			} else {
				$position['path'] = '/' . implode('/', array_filter(explode('/', (string)$position['path']), static fn (string $segment): bool => $segment !== ''));
				$this->config->setValueArray($user->getUID(), Application::APP_ID, self::BROWSE_POSITION_KEY, $position);
			}
			unset($valid[self::BROWSE_POSITION_KEY]);
		}
		if (array_key_exists(self::EDIT_COPY_SELECTION_KEY, $valid)) {
			/** @var array<string, bool>|null $selection */
			$selection = $valid[self::EDIT_COPY_SELECTION_KEY];
			if ($selection === null) {
				$this->config->deleteUserConfig($user->getUID(), Application::APP_ID, self::EDIT_COPY_SELECTION_KEY);
			} else {
				$this->config->setValueArray($user->getUID(), Application::APP_ID, self::EDIT_COPY_SELECTION_KEY, $selection);
			}
			unset($valid[self::EDIT_COPY_SELECTION_KEY]);
		}
		if (array_key_exists(self::EXPORT_FOLDER_KEY, $valid) && $valid[self::EXPORT_FOLDER_KEY] === null) {
			$this->config->deleteUserConfig($user->getUID(), Application::APP_ID, self::EXPORT_FOLDER_KEY);
		}
		foreach ($valid as $key => $value) {
			if (is_array($value) || $value === null) {
				continue;
			}
			if (is_int($value)) {
				$this->config->setValueInt($user->getUID(), Application::APP_ID, $key, $value);
			} elseif (is_string($value)) {
				$this->config->setValueString($user->getUID(), Application::APP_ID, $key, $value);
			} else {
				$this->config->setValueBool($user->getUID(), Application::APP_ID, $key, $value);
			}
		}
		return $this->get($user);
	}

	private function isValid(int|string $key, mixed $value): bool {
		if ($key === self::YEAR_KEY) {
			return is_int($value) && $value >= self::FIRST_YEAR && $value <= self::LAST_YEAR;
		}
		if ($key === self::IMMICH_FILTERS_KEY) {
			return $this->isImmichFilters($value, false);
		}
		if ($key === self::IMMICH_ALBUM_FILTERS_KEY) {
			return $this->isImmichFilters($value, true);
		}
		if ($key === self::BROWSE_POSITION_KEY) {
			return $value === null || $this->isBrowsePosition($value);
		}
		if ($key === self::EDIT_COPY_SELECTION_KEY) {
			return $value === null || $this->isCopySelection($value);
		}
		if ($key === self::INFO_OVERLAY_KEY) {
			return in_array($value, self::INFO_OVERLAY_STATES, true);
		}
		if ($key === self::EXPORT_FOLDER_KEY) {
			return $value === null || (is_string($value) && $value !== '' && strlen($value) <= self::MAX_PATH_BYTES);
		}
		if ($key === self::WHATS_NEW_SEEN_KEY) {
			return is_string($value) && preg_match(self::VERSION, $value) === 1;
		}
		return in_array($key, self::KEYS, true) && is_bool($value);
	}

	/**
	 * The stored album filters with the given ones saved last, without the oldest beyond the bound.
	 * @param array<string, array<mixed>> $albums
	 * @return array<array-key, mixed>
	 */
	private function lastSaved(IUser $user, array $albums): array {
		$stored = array_diff_key($this->config->getValueArray($user->getUID(), Application::APP_ID, self::IMMICH_ALBUM_FILTERS_KEY), $albums);
		return array_slice([...$stored, ...$albums], -self::MAX_ALBUMS, null, true);
	}

	/** Exactly a non-empty path of bounded size, a subfolders boolean and a positive file id or null. */
	private function isBrowsePosition(mixed $value): bool {
		if (!is_array($value)) {
			return false;
		}
		$keys = array_keys($value);
		sort($keys);
		if ($keys !== ['fileId', 'path', 'subfolders']) {
			return false;
		}
		return is_string($value['path']) && $value['path'] !== '' && strlen($value['path']) <= self::MAX_PATH_BYTES
			&& is_bool($value['subfolders'])
			&& ($value['fileId'] === null || (is_int($value['fileId']) && $value['fileId'] > 0));
	}

	/** A non-empty object of at most MAX_COPY_SETTINGS setting ids, each with a boolean; an empty one decodes like a list. */
	private function isCopySelection(mixed $value): bool {
		if (!is_array($value) || $value === [] || count($value) > self::MAX_COPY_SETTINGS) {
			return false;
		}
		foreach ($value as $id => $checked) {
			if (preg_match(self::COPY_SETTING_ID, (string)$id) !== 1 || !is_bool($checked)) {
				return false;
			}
		}
		return true;
	}

	/** A non-empty object of connection ids, or of `<connectionId>/<albumId>` keys, each holding an object of filters of bounded size; a numeric id decodes as an int key. */
	private function isImmichFilters(mixed $value, bool $perAlbum): bool {
		if (!is_array($value) || $value === []) {
			return false;
		}
		foreach ($value as $key => $filters) {
			[$connectionId, $albumId] = $perAlbum ? explode('/', (string)$key, 2) + [1 => ''] : [(string)$key, null];
			if (preg_match(ConnectionsFileShape::ID, $connectionId) !== 1
				|| ($albumId !== null && preg_match(AssetDecision::ASSET_ID, $albumId) !== 1)
				|| !is_array($filters) || ($filters !== [] && array_is_list($filters))
				|| strlen((string)json_encode($filters)) > self::MAX_FILTERS_BYTES) {
				return false;
			}
		}
		return true;
	}
}
