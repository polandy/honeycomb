<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Settings;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LibraryRootPaths;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Domain\Reason;
use OCP\Config\IUserConfig;
use OCP\IUser;
use stdClass;

/** Keeps each user's settings as one JSON object, self-changing lists each under its own key; the client checks fields (ADR 0014, ADR 0051). */
final class SettingsService {
	/** The largest encoded settings object, or list, that is stored. */
	public const int MAX_BYTES = 8192;

	private const string KEY = 'settings';

	private const string ROOTS = 'libraryRoots';

	/** The key of the old folder priority, read once for its migration into pair rules (ADR 0121). */
	private const string DUPLICATE_FOLDERS_KEY = 'duplicate_folders';

	/** Each list's field in the settings object and its own key. */
	private const array LISTS = ['moveRecent' => 'move_recent', 'moveFavourites' => 'move_favourites', 'moveJobCodes' => 'move_job_codes', self::ROOTS => 'library_roots'];

	public function __construct(
		private IUserConfig $config,
	) {
	}

	/** The stored settings with each stored list, an empty object when none or no object is stored. */
	public function get(IUser $user): stdClass {
		$settings = $this->storedObject($user->getUID());
		foreach (self::LISTS as $field => $key) {
			$list = $this->storedList($user, $key);
			if ($list !== null) {
				$settings->{$field} = $list;
			}
		}
		return $settings;
	}

	/** The user's pairing extension lists (LISTING-002), the defaults when the stored ones are unset or invalid. */
	public function pairing(string $userId): PairingExtensions {
		$settings = $this->storedObject($userId);
		try {
			return PairingExtensions::fromRequest($settings->rawExtensions ?? null, $settings->renderedExtensions ?? null);
		} catch (InvalidRequestException) {
			return PairingExtensions::defaults();
		}
	}

	/** The user's pairing extension lists and folder mode (LISTING-002). */
	public function pairingRules(string $userId): PairingRules {
		return PairingRules::stored($this->pairing($userId), $this->storedObject($userId)->folderMode ?? null);
	}

	/**
	 * The user's old folder priority, the first kept first, null when none is stored (DUPLICATES-007.8).
	 * @return ?list<string>
	 */
	public function legacyDuplicateFolders(string $userId): ?array {
		$stored = $this->config->getValueString($userId, Application::APP_ID, self::DUPLICATE_FOLDERS_KEY, '');
		if ($stored === '') {
			return null;
		}
		/** @var mixed $list */
		$list = json_decode($stored);
		return is_array($list) ? array_values(array_filter($list, is_string(...))) : [];
	}

	/** Removes the old folder priority once it became pair rules. */
	public function forgetDuplicateFolders(string $userId): void {
		$this->config->deleteUserConfig($userId, Application::APP_ID, self::DUPLICATE_FOLDERS_KEY);
	}

	/**
	 * Stores the whole settings object without the lists and returns the settings as stored.
	 * @throws InvalidRequestException for anything but an object, or one over MAX_BYTES encoded
	 */
	public function save(IUser $user, mixed $settings): stdClass {
		if (!is_array($settings) || ($settings !== [] && array_is_list($settings))) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'settings must be a JSON object');
		}
		$encoded = $this->encode((object)array_diff_key($settings, self::LISTS), 'settings must be at most ' . self::MAX_BYTES . ' bytes');
		$this->carryOverLists($user);
		$this->config->setValueString($user->getUID(), Application::APP_ID, self::KEY, $encoded);
		return $this->get($user);
	}

	/**
	 * Stores one whole list under its own key and returns it.
	 * @return list<string>
	 * @throws InvalidRequestException for an unknown list, anything but a list of strings, or one over MAX_BYTES encoded
	 */
	public function saveList(IUser $user, string $name, mixed $items): array {
		$key = self::LISTS[$name] ?? throw InvalidRequestException::because(Reason::UnknownName, 'there is no settings list ' . $name);
		if (!is_array($items) || !array_is_list($items) || array_filter($items, is_string(...)) !== $items) {
			throw InvalidRequestException::because(Reason::NotAList, 'a settings list must be a JSON list of strings');
		}
		if ($name === self::ROOTS) {
			$this->checkRoots($items);
		}
		$encoded = $this->encode($items, 'a settings list must be at most ' . self::MAX_BYTES . ' bytes');
		$this->config->setValueString($user->getUID(), Application::APP_ID, $key, $encoded);
		return $items;
	}

	/**
	 * @param list<string> $roots
	 * @throws InvalidRequestException for the home folder, a root that repeats or one inside another (FOLDERS-004)
	 */
	private function checkRoots(array $roots): void {
		$kept = [];
		foreach ($roots as $root) {
			$path = LibraryRootPaths::normalize($root);
			if ($path === '/') {
				throw InvalidRequestException::because(Reason::BadValue, 'the home folder cannot be a library root');
			}
			foreach ($kept as $other) {
				if ($other === $path) {
					throw InvalidRequestException::because(Reason::Duplicate, "$path is already a library root");
				}
				if (str_starts_with($path, $other . '/') || str_starts_with($other, $path . '/')) {
					throw InvalidRequestException::because(Reason::BadValue, "$path and $other lie inside one another");
				}
			}
			$kept[] = $path;
		}
	}

	/** Writes each list still in the stored object, from before ADR 0051, into its own key while that is unset. */
	private function carryOverLists(IUser $user): void {
		$stored = $this->storedObject($user->getUID());
		foreach (self::LISTS as $field => $key) {
			if (property_exists($stored, $field) && $this->storedList($user, $key) === null) {
				$this->config->setValueString($user->getUID(), Application::APP_ID, $key, json_encode($stored->{$field}, JSON_THROW_ON_ERROR));
			}
		}
	}

	/** The stored object, an empty one when none or no object is stored. */
	private function storedObject(string $userId): stdClass {
		/** @var mixed $stored */
		$stored = json_decode($this->config->getValueString($userId, Application::APP_ID, self::KEY, '{}'));
		return $stored instanceof stdClass ? $stored : new stdClass();
	}

	/** The list stored under its own key, empty when that is no list, null when the key is unset. */
	private function storedList(IUser $user, string $key): ?array {
		$stored = $this->config->getValueString($user->getUID(), Application::APP_ID, $key, '');
		if ($stored === '') {
			return null;
		}
		/** @var mixed $list */
		$list = json_decode($stored);
		return is_array($list) ? $list : [];
	}

	/** The value as JSON. @throws InvalidRequestException when it is over MAX_BYTES encoded */
	private function encode(object|array $value, string $tooLarge): string {
		$encoded = json_encode($value, JSON_THROW_ON_ERROR);
		if (strlen($encoded) > self::MAX_BYTES) {
			throw InvalidRequestException::because(Reason::TooLarge, $tooLarge);
		}
		return $encoded;
	}
}
