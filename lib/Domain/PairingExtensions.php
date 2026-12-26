<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The RAW and rendered extension lists of the user's pairing settings (LISTING-002), lower case. */
final readonly class PairingExtensions {
	/** The default lists and subfolder names, one file read by `src/logic/pairing.ts` too (ADR 0006). */
	private const string DEFAULTS_FILE = __DIR__ . '/pairing-extensions.json';

	/** An extension of letters and digits only, as the settings accept it. */
	private const string EXTENSION = '/^[\p{L}\p{N}]+$/u';

	private const string SIDECAR = 'xmp';

	/**
	 * @param array<string, 'raw'|'rendered'> $roles each extension's role
	 * @param array<string, true> $videos the video extensions no list claimed, each a rendered single that never pairs (ADR 0125)
	 */
	private function __construct(
		private array $roles,
		private array $videos = [],
	) {
	}

	/** The default lists. */
	public static function defaults(): self {
		return self::fromRequest(null, null);
	}

	/**
	 * The lists a request sent, each left out one the default.
	 * @throws InvalidRequestException for an empty list, an invalid extension or one in both lists
	 */
	public static function fromRequest(mixed $raw, mixed $rendered): self {
		$defaults = self::defaultLists();
		$roles = array_fill_keys(self::listed($raw ?? $defaults['raw']), 'raw');
		foreach (self::listed($rendered ?? $defaults['rendered']) as $extension) {
			if (isset($roles[$extension])) {
				throw InvalidRequestException::because(Reason::Conflict, "the extension $extension is in both lists");
			}
			$roles[$extension] = 'rendered';
		}
		$videos = [];
		foreach ($defaults['video'] as $extension) {
			if (!isset($roles[$extension])) {
				$roles[$extension] = 'rendered';
				$videos[$extension] = true;
			}
		}
		return new self($roles, $videos);
	}

	/** @return array{raw: string, rendered: string} the subfolder names of the separate-subfolders mode without names of its own */
	public static function defaultSubfolders(): array {
		return self::defaultLists()['subfolders'];
	}

	/** @return array{raw: list<string>, rendered: list<string>, video: list<string>, subfolders: array{raw: string, rendered: string}} */
	private static function defaultLists(): array {
		/** @psalm-suppress ForbiddenCode Reads the app's own list, not a user file. */
		$json = (string)file_get_contents(self::DEFAULTS_FILE);
		/** @var array{raw: list<string>, rendered: list<string>, video: list<string>, subfolders: array{raw: string, rendered: string}} $lists */
		$lists = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
		return $lists;
	}

	/** Whether a file of this extension is a RAW or a rendered member, or null for neither. */
	public function roleOf(string $extension): ?string {
		return $this->roles[strtolower($extension)] ?? null;
	}

	/** The key a file pairs under within its folder: its lower-case base name, a video's whole name so it never pairs. */
	public function pairingBase(string $fileName): string {
		$extension = strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
		return mb_strtolower(isset($this->videos[$extension]) ? $fileName : pathinfo($fileName, PATHINFO_FILENAME));
	}

	/**
	 * @return list<string> the lower-case extensions of `$value`
	 * @throws InvalidRequestException unless it is a non-empty list of valid extensions
	 */
	private static function listed(mixed $value): array {
		if (!is_array($value) || $value === [] || !array_is_list($value)) {
			throw InvalidRequestException::because(Reason::NotAList, 'an extension list must be a non-empty list');
		}
		return array_map(static function (mixed $extension): string {
			if (!is_string($extension) || preg_match(self::EXTENSION, $extension) !== 1 || strtolower($extension) === self::SIDECAR) {
				throw InvalidRequestException::because(Reason::BadValue, 'an extension must be letters and digits, not xmp');
			}
			return strtolower($extension);
		}, $value);
	}
}
