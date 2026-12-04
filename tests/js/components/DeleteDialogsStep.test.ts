// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { DeleteDialog } from '../../../src/trash/delete-flow.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DeleteDialogs from '../../../src/components/DeleteDialogs.vue'
import DeleteReport from '../../../src/components/DeleteReport.vue'
import DeleteSummary from '../../../src/components/DeleteSummary.vue'
import PermanentDeleteWarning from '../../../src/components/PermanentDeleteWarning.vue'
import RawRemovalSummary from '../../../src/components/RawRemovalSummary.vue'
import RejectReview from '../../../src/components/RejectReview.vue'
import { trashReport, wholePictures } from '../../../src/logic/trash-report.ts'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { DialogStub } from './stubs.ts'

const [PICTURE] = picturesOf([listingEntry(1, '/Trip/IMG_1.JPG', { size: 1024 })]) as Picture<ListingEntry>[]
const REPORT = trashReport(wholePictures([PICTURE!]), [[{ fileId: 1, result: 'locked' }]])
const SET = { paths: ['/Trip'], subfolders: true }
const REMOVAL = { removed: [PICTURE!], kept: [], rejected: 0, singles: 0 }

function mountDialogs(dialog: DeleteDialog | null, rawRemoval: typeof REMOVAL | null = null) {
	return mount(DeleteDialogs, {
		props: { dialog, rejected: [PICTURE!], rawRemoval, folderSet: SET, folders: 1, busy: false },
		global: { stubs: { NcDialog: DialogStub } },
	})
}

describe('DeleteDialogs', () => {
	it('shows no dialog while none is open', () => {
		expect(mountDialogs(null).find('[role="dialog"]').exists()).toBe(false)
	})

	// spec: DELETE-002.1
	it('shows the reject review and relays its rescue and continue', async () => {
		const wrapper = mountDialogs({ kind: 'review' })
		const review = wrapper.findComponent(RejectReview)

		await review.vm.$emit('rescue', PICTURE)
		await review.vm.$emit('confirm')
		await review.vm.$emit('cancel')

		expect(wrapper.emitted('rescue')).toEqual([[PICTURE]])
		expect(wrapper.emitted('continue')).toHaveLength(1)
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	// spec: DELETE-002.7
	it('shows the delete summary and relays back, confirm and cancel', async () => {
		const wrapper = mountDialogs({ kind: 'summary', pictures: [PICTURE!], fromReview: true })
		const summary = wrapper.findComponent(DeleteSummary)

		await summary.vm.$emit('back')
		await summary.vm.$emit('confirm')
		await summary.vm.$emit('cancel')

		expect(summary.props('fromReview')).toBe(true)
		expect(wrapper.emitted('back')).toHaveLength(1)
		expect(wrapper.emitted('confirm')).toHaveLength(1)
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	// spec: DELETE-003.4
	it('shows the Remove RAWs summary and relays a Keep RAW toggle', async () => {
		const wrapper = mountDialogs({ kind: 'raws', pictures: [PICTURE!] }, REMOVAL)

		await wrapper.findComponent(RawRemovalSummary).vm.$emit('toggle', PICTURE)

		expect(wrapper.emitted('toggleKeepRaw')).toEqual([[PICTURE]])
	})

	// spec: DELETE-003.3
	it('shows nothing for the Remove RAWs step before its removal is known', () => {
		expect(mountDialogs({ kind: 'raws', pictures: [PICTURE!] }).find('[role="dialog"]').exists()).toBe(false)
	})

	// spec: DELETE-002.21
	it('shows the permanent-delete warning and relays confirm and cancel', async () => {
		const dialog: DeleteDialog = { kind: 'permanent', files: [], report: REPORT, skipped: [], done: () => 'Done', expect: null }
		const wrapper = mountDialogs(dialog)
		const warning = wrapper.findComponent(PermanentDeleteWarning)

		await warning.vm.$emit('confirm')
		await warning.vm.$emit('cancel')

		expect(wrapper.emitted('confirm')).toHaveLength(1)
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	// spec: DELETE-002.10
	it('shows the report and relays close, retry and reload', async () => {
		const wrapper = mountDialogs({ kind: 'report', report: REPORT, skipped: [], expect: null })
		const report = wrapper.findComponent(DeleteReport)

		await report.vm.$emit('close')
		await report.vm.$emit('retry')
		await report.vm.$emit('reload')

		expect(wrapper.emitted('close')).toHaveLength(1)
		expect(wrapper.emitted('retry')).toHaveLength(1)
		expect(wrapper.emitted('reload')).toHaveLength(1)
	})
})
