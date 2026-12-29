<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** What the new sidecars of a JPEG with embedded XMP start from, as `src/logic/xmp/embedded-start.ts` has it (XMP-003.65). */
final class EmbeddedStart {
	private const string INTEGER = '/^[+-]?\d+$/D';
	private const int MAX_ORIENTATION = 8;

	/** For the sidecar that hides the embedded XMP: every value of it, also unknown ones, but develop settings; its decision in honeycomb's fields. */
	public static function hiding(XmpPacket $embedded, bool $isPair): XmpPacket {
		$carried = array_filter($embedded->properties, static fn (string $key): bool => !XmpNames::staysInJpeg($key), ARRAY_FILTER_USE_KEY);
		$stated = PacketDecision::of($embedded, $isPair)->properties();
		if (PacketDecision::holdsUnknownLabel($embedded)) {
			unset($stated[XmpNames::LABEL]);
		}
		return new XmpPacket([...$carried, ...$stated], $embedded->prefixes);
	}

	/** For the RAW's sidecar beside it, which wins a tie: the decision and the orientation. */
	public static function beside(XmpPacket $embedded, bool $isPair): XmpPacket {
		$text = XmpText::trim($embedded->text(XmpNames::ORIENTATION) ?? '');
		$orientation = preg_match(self::INTEGER, $text) === 1 ? (int)$text : 0;
		$turn = $orientation >= 1 && $orientation <= self::MAX_ORIENTATION ? [XmpNames::ORIENTATION => XmpNode::text((string)$orientation)] : [];
		return new XmpPacket([...PacketDecision::of($embedded, $isPair)->properties(), ...$turn]);
	}
}
