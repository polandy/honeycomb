<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** Text as the TypeScript writer trims, orders and escapes it, so both write the same bytes. */
final class XmpText {
	/** What `String.prototype.trim` takes off. */
	private const string SPACE = '[\t\n\x0B\f\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]+';
	/** What the `Char` production of XML 1.0 leaves out. */
	private const string FORBIDDEN = '/[^\t\n\r\x{20}-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u';

	/** The text without the white space around it. */
	public static function trim(string $text): string {
		return (string)preg_replace('/^' . self::SPACE . '|' . self::SPACE . '$/Du', '', $text);
	}

	/** Compares by UTF-16 code units, as JavaScript does. */
	public static function compare(string $left, string $right): int {
		return strcmp(self::utf16($left), self::utf16($right));
	}

	private static function utf16(string $text): string {
		return (string)mb_convert_encoding($text, 'UTF-16BE', 'UTF-8');
	}

	/** Text content, with what would end or change it escaped. */
	public static function content(string $text): string {
		return strtr(self::allowed($text), ['&' => '&amp;', '<' => '&lt;', '>' => '&gt;', "\r" => '&#13;']);
	}

	/** An attribute value that reads back as given between `$quote`s. */
	public static function attribute(string $value, string $quote = '"'): string {
		$escaped = strtr(self::allowed($value), ['&' => '&amp;', '<' => '&lt;', '"' => '&quot;', "\t" => '&#9;', "\n" => '&#10;', "\r" => '&#13;']);
		return $quote === '"' ? $escaped : str_replace($quote, '&apos;', $escaped);
	}

	private static function allowed(string $text): string {
		return (string)preg_replace(self::FORBIDDEN, '', $text);
	}
}
