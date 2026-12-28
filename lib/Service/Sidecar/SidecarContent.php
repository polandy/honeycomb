<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

/** Byte checks that refuse what cannot be an XMP packet; the XMP itself is parsed in TypeScript (ADR 0006, ADR 0016) and by the tag runs of the selection folders (ADR 0134). */
final class SidecarContent {
	private const string BYTE_ORDER_MARK = "\xEF\xBB\xBF";
	private const string ENCODING = 'UTF-8';
	private const string NUL = "\0";
	private const string WHITESPACE = " \t\r\n";
	/** What a packet may start with, after the byte order mark and whitespace. */
	private const array STARTS = ['<?xpacket', '<x:xmpmeta', '<?xml'];
	/** Markup that would let a reader expand entities. */
	private const array FORBIDDEN = ['<!DOCTYPE', '<!ENTITY'];
	private const string RDF_OPEN = '<rdf:RDF';
	private const string RDF_CLOSE = '</rdf:RDF>';
	private const string END = '>';

	/** Whether the bytes can be an XMP packet: a plain text check, no parser. */
	public static function isPacket(string $bytes): bool {
		if (strlen($bytes) < SidecarLimits::MIN_BYTES || !mb_check_encoding($bytes, self::ENCODING) || str_contains($bytes, self::NUL)) {
			return false;
		}
		foreach (self::FORBIDDEN as $markup) {
			if (stripos($bytes, $markup) !== false) {
				return false;
			}
		}
		$text = str_starts_with($bytes, self::BYTE_ORDER_MARK) ? substr($bytes, strlen(self::BYTE_ORDER_MARK)) : $bytes;
		$open = strpos($text, self::RDF_OPEN);
		return self::startsLikeAPacket(ltrim($text, self::WHITESPACE))
			&& $open !== false
			&& strpos($text, self::RDF_CLOSE, $open) !== false
			&& str_ends_with(rtrim($text, self::WHITESPACE), self::END);
	}

	private static function startsLikeAPacket(string $text): bool {
		foreach (self::STARTS as $start) {
			if (str_starts_with($text, $start)) {
				return true;
			}
		}
		return false;
	}
}
