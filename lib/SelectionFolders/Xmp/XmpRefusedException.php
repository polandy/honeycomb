<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** A sidecar the tag writer cannot read or write safely, with why; it is left as it is (SELFOLDERS-004.16). */
final class XmpRefusedException extends \Exception {
	public const string NOT_UTF_8 = 'not-utf-8';
	public const string DOCTYPE = 'doctype';
	public const string MALFORMED = 'malformed';
	public const string NOT_XMP = 'not-xmp';
	public const string CONFLICT = 'conflict';
	public const string SELF_CHECK = 'selfCheck';

	/** @param self::* $reason the word the TypeScript reader gives the same refusal */
	public function __construct(
		public readonly string $reason,
		public readonly ?string $path = null,
	) {
		parent::__construct("The sidecar is refused: $reason");
	}

	/** The refusal with the sidecar it is about. */
	public function at(string $path): self {
		return new self($this->reason, $path);
	}
}
