<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Removes URLs, paths and queries from a browser error's text, keeping the app's own script names and line numbers (APP-004.14, ADR 0087). */
final class ClientErrorScrubber {
	public const string URL = '<url>';
	public const string PATH = '<path>';
	public const string QUERY = '<query>';

	// One pass with alternation, so a replacement is never scanned again.
	private const string PATTERN = '~'
		. '(?<url>[a-z][a-z0-9+.\-]*://[^\s()<>"\'`]+)'
		. '|(?<quoted>(["\'`])(?![a-z][a-z0-9+.\-]*://)[^"\'`\r\n]*[/\\\\][^"\'`\r\n]*\g{-1})'
		. '|(?<path>(?:[A-Za-z]:)?[^\s"\'`()<>@:]*[/\\\\][^\s"\'`()<>@]*)'
		. '|(?<query>\?[^\s?]*=\S*)'
		. '~i';

	/** The app's script with its line and column at the end of a URL; the query and fragment between go. */
	private const string APP_SCRIPT = '~/honeycomb/js/([\w.\-]+\.m?js)(?:\?[^#:]*)?(?:#[^:]*)?((?::\d+){0,2})$~';

	/** `$text` with every URL, path and query replaced by a placeholder. */
	public static function scrub(string $text): string {
		return (string)preg_replace_callback(self::PATTERN, self::replace(...), $text);
	}

	/** @param array<array-key, string> $match */
	private static function replace(array $match): string {
		if (($match['url'] ?? '') !== '') {
			return preg_match(self::APP_SCRIPT, $match['url'], $script) === 1 ? 'honeycomb/js/' . $script[1] . $script[2] : self::URL;
		}
		if (($match['quoted'] ?? '') !== '') {
			$quote = $match['quoted'][0];
			return $quote . self::PATH . $quote;
		}
		return ($match['path'] ?? '') !== '' ? self::PATH : self::QUERY;
	}
}
