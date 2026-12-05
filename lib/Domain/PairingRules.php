<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The pairing settings a listing request carries: the extension lists and the separate-subfolders mode (LISTING-001, ADR 0078). */
final readonly class PairingRules {
	/** @param ?array{string, string} $subfolders the RAW and the rendered subfolder names, null for the same folder */
	private function __construct(
		public PairingExtensions $extensions,
		public ?array $subfolders,
	) {
	}

	/** The default lists in the same folder. */
	public static function defaults(): self {
		return new self(PairingExtensions::defaults(), null);
	}

	/**
	 * The rules a request sent; the two subfolder names together pick the separate-subfolders mode.
	 * @throws InvalidRequestException for an invalid list or a subfolder name that is empty, has a slash or comes alone
	 */
	public static function fromRequest(mixed $raw, mixed $rendered, mixed $rawSubfolder, mixed $renderedSubfolder): self {
		$extensions = PairingExtensions::fromRequest($raw, $rendered);
		if ($rawSubfolder === null && $renderedSubfolder === null) {
			return new self($extensions, null);
		}
		if (!self::isName($rawSubfolder) || !self::isName($renderedSubfolder)) {
			throw InvalidRequestException::because(Reason::BadValue, 'a subfolder name is a non-empty name without a slash, both names together');
		}
		return new self($extensions, [$rawSubfolder, $renderedSubfolder]);
	}

	/** @psalm-assert-if-true string $name */
	private static function isName(mixed $name): bool {
		return is_string($name) && $name !== '' && !str_contains($name, '/');
	}
}
