// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const NUMBER = /\d(?:[\d,.'’\p{Zs}]*\d)?/gu

/** The numbers in `text`, whatever the locale groups digits with (20,000, 20'000, 20 000). */
export function countsIn(text: string): number[] {
	return (text.match(NUMBER) ?? []).map((found) => Number(found.replace(/\D/g, '')))
}
