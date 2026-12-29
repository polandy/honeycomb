<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** The decision a sidecar states, which a new sidecar beside it must repeat, as `src/logic/xmp/decision.ts` reads it (ADR 0032). */
final readonly class PacketDecision {
	private const string INTEGER = '/^[+-]?\d+$/D';
	private const string REAL = '/^[+-]?(?:\d+\.?\d*|\.\d+)$/D';
	private const int MAX_RATING = 5;
	private const int REJECTED = -1;
	private const int PICKED = 1;
	private const int PICK_LABEL_REJECTED = 1;
	private const int PICK_LABEL_ACCEPTED = 3;
	private const int MAX_URGENCY = 8;
	/** digiKam's `xmp:Label` texts by its colour label index, 0 being none. */
	private const array LABEL_TEXTS = ['NoColor', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Gray', 'Black', 'White'];
	/** digiKam's index of each of darktable's colour labels. */
	private const array DARKTABLE_INDEXES = [1, 3, 4, 5, 6];

	/**
	 * @param int $flag 1 picked, -1 rejected, 0 unflagged
	 * @param int $colourLabel digiKam's index, 0 for none
	 */
	private function __construct(
		private int $rating = 0,
		private int $flag = 0,
		private int $colourLabel = 0,
		private bool $keepRaw = false,
	) {
	}

	public static function undecided(): self {
		return new self();
	}

	/** The decision of one packet, each value from its first valid source. */
	public static function of(XmpPacket $packet, bool $isPair): self {
		$rating = self::number($packet, XmpNames::RATING, self::REAL);
		$valid = $rating !== null && $rating >= 0 && $rating <= self::MAX_RATING ? (int)floor($rating) : 0;
		$keepRaw = $isPair && strtolower(XmpText::trim($packet->text(XmpNames::KEEP_RAW) ?? '')) === 'true';
		return new self($valid, self::flagOf($packet) ?? ($rating === (float)self::REJECTED ? self::REJECTED : 0), self::colourLabelOf($packet), $keepRaw);
	}

	/** Whether `xmp:Label` holds a text of the user's own label set. */
	public static function holdsUnknownLabel(XmpPacket $packet): bool {
		$text = $packet->text(XmpNames::LABEL) ?? '';
		return $text !== '' && !in_array($text, self::LABEL_TEXTS, true);
	}

	/** @return array<string, XmpNode> the properties that state it in a new sidecar */
	public function properties(): array {
		$texts = [XmpNames::RATING => (string)$this->rating];
		if ($this->flag !== 0) {
			$isPicked = $this->flag === self::PICKED;
			$texts[XmpNames::PICK_LABEL] = (string)($isPicked ? self::PICK_LABEL_ACCEPTED : self::PICK_LABEL_REJECTED);
			$texts[XmpNames::PICK] = (string)$this->flag;
			$texts[XmpNames::GOOD] = $isPicked ? 'True' : 'False';
		}
		$texts[XmpNames::COLOR_LABEL] = (string)$this->colourLabel;
		if ($this->colourLabel !== 0) {
			$texts[XmpNames::LABEL] = self::LABEL_TEXTS[$this->colourLabel];
		}
		if ($this->keepRaw) {
			$texts[XmpNames::KEEP_RAW] = 'True';
		}
		return array_map(XmpNode::text(...), $texts);
	}

	/** The flag of PickLabel, pick or good, whichever is valid first. */
	private static function flagOf(XmpPacket $packet): ?int {
		$label = self::number($packet, XmpNames::PICK_LABEL, self::INTEGER);
		if ($label !== null && $label >= 0 && $label <= self::PICK_LABEL_ACCEPTED) {
			return match ((int)$label) {
				self::PICK_LABEL_ACCEPTED => self::PICKED,
				self::PICK_LABEL_REJECTED => self::REJECTED,
				default => 0,
			};
		}
		$pick = self::number($packet, XmpNames::PICK, self::INTEGER);
		if ($pick !== null && abs($pick) === 1.0) {
			return (int)$pick;
		}
		return match (strtolower(XmpText::trim($packet->text(XmpNames::GOOD) ?? ''))) {
			'true' => self::PICKED,
			'false' => self::REJECTED,
			default => null,
		};
	}

	/** ColorLabel, then a known label text, then darktable's lowest index, then the urgency. */
	private static function colourLabelOf(XmpPacket $packet): int {
		$index = self::number($packet, XmpNames::COLOR_LABEL, self::INTEGER);
		if ($index !== null && $index >= 0 && $index < count(self::LABEL_TEXTS)) {
			return (int)$index;
		}
		$named = array_search($packet->text(XmpNames::LABEL), self::LABEL_TEXTS, true);
		if ($named !== false) {
			return $named;
		}
		$labels = $packet->properties[XmpNames::DARKTABLE_LABELS] ?? null;
		$numbers = array_map(static fn (XmpNode $item): ?float => $item->kind === XmpNode::TEXT ? self::numberIn($item->text, self::INTEGER) : null, $labels->items ?? []);
		$valid = array_filter($numbers, static fn (?float $number): bool => $number !== null && $number >= 0 && $number < count(self::DARKTABLE_INDEXES));
		if ($valid !== []) {
			return self::DARKTABLE_INDEXES[(int)min($valid)];
		}
		$urgency = self::number($packet, XmpNames::URGENCY, self::INTEGER);
		return $urgency !== null && $urgency >= 1 && $urgency <= self::MAX_URGENCY ? (int)$urgency : 0;
	}

	/** @param self::INTEGER|self::REAL $form */
	private static function number(XmpPacket $packet, string $key, string $form): ?float {
		return self::numberIn($packet->text($key) ?? '', $form);
	}

	/** @param self::INTEGER|self::REAL $form */
	private static function numberIn(string $text, string $form): ?float {
		$trimmed = XmpText::trim($text);
		return preg_match($form, $trimmed) === 1 ? (float)$trimmed : null;
	}
}
