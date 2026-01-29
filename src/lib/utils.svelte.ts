import type { PatientEvent, IndexEntry, DAOHResult } from './types';

// Supported formats
export type DateFormat = 'dmy' | 'mdy' | 'ymd';

export function parseDateFlexible(raw: string, preferredFormat: DateFormat = 'dmy'): Date | null {
	if (!raw?.trim()) return null;

	// Normalize: remove extra spaces, handle common separators
	const cleaned = raw.trim().replace(/\s+/g, ' ');

	// Split into date + optional time parts
	const [datePart, timePart = '00:00:00'] = cleaned.split(' ');

	// Parse DATE part
	let y: number, m: number, d: number;

	// Try to detect ISO yyyy-mm-dd automatically (most reliable)
	if (/^\d{4}-\d{1,2}-\d{1,2}/.test(datePart)) {
		const parts = datePart.split('-');
		[y, m, d] = parts.map(Number);
	}
	// Otherwise use user-selected format
	else {
		const parts = datePart.split(/[-\/]/);
		if (parts.length !== 3) return null;

		if (preferredFormat === 'dmy') {
			[d, m, y] = parts.map(Number);
		} else if (preferredFormat === 'mdy') {
			[m, d, y] = parts.map(Number);
		} else {
			// 'ymd'
			[y, m, d] = parts.map(Number);
		}
	}

	// Handle 2-digit years (assume 2000–2099 for recent clinical data)
	if (y != null && y < 100) y += 2000;

	if (isNaN(y) || isNaN(m) || isNaN(d) || m < 1 || m > 12 || d < 1 || d > 31) {
		return null;
	}

	// Parse optional TIME part
	let hours = 0,
		minutes = 0,
		seconds = 0;

	if (timePart && timePart !== '00:00:00') {
		const timeMatch = timePart.match(/^(\d{1,2}):?(\d{2})(?::(\d{2}))?(?:\s*[AP]M)?/i);
		if (timeMatch) {
			hours = parseInt(timeMatch[1], 10);
			minutes = parseInt(timeMatch[2], 10);
			seconds = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;

			// Handle 12-hour AM/PM if present (simple version)
			if (/PM/i.test(timePart) && hours < 12) hours += 12;
			if (/AM/i.test(timePart) && hours === 12) hours = 0;
		} else {
			// If time looks invalid, fall back to midnight
			hours = minutes = seconds = 0;
		}
	}

	// Create date (local timezone – usually what you want for hospital data)
	const date = new Date(y, m - 1, d, hours, minutes, seconds, 0);

	return isNaN(date.getTime()) ? null : date;
}

// NEW: Parse CSV headers only
export function parseCSVHeaders(csv: string): string[] {
	const lines = csv.trim().split(/\r?\n/);
	if (lines.length < 1) return [];
	return lines[0].split(',').map((h) => h.trim());
}

// UPDATED: Parse CSV with column mapping
export async function parseCSV(
	csv: string,
	dateFormat: DateFormat = 'dmy',
	columnMapping: { patientID: string; admission: string; discharge: string; dod?: string },
	onProgress?: (percent: number) => void
): Promise<PatientEvent[]> {
	const lines = csv.trim().split(/\r?\n/);
	if (lines.length < 2) return [];

	const headers = lines[0].split(',').map((h) => h.trim());

	// Create index map for quick lookups
	const headerIndex: Record<string, number> = {};
	headers.forEach((h, i) => (headerIndex[h] = i));

	const result: PatientEvent[] = [];
	const totalRows = lines.length - 1;
	const batchSize = 400;

	for (let i = 1; i < lines.length; i += batchSize) {
		const end = Math.min(i + batchSize, lines.length);

		for (let lineIdx = i; lineIdx < end; lineIdx++) {
			const line = lines[lineIdx];
			if (!line.trim()) continue;

			const values = line.split(',').map((v) => v.trim());

			const entry = {
				patientID: values[headerIndex[columnMapping.patientID]] || '',
				admission: parseDateFlexible(values[headerIndex[columnMapping.admission]], dateFormat),
				discharge: parseDateFlexible(values[headerIndex[columnMapping.discharge]], dateFormat),
				dod: columnMapping.dod
					? parseDateFlexible(values[headerIndex[columnMapping.dod]], dateFormat)
					: null
			};

			if (
				entry.patientID &&
				entry.admission &&
				entry.discharge &&
				!isNaN(entry.admission.getTime()) &&
				!isNaN(entry.discharge.getTime())
			) {
				result.push(entry as PatientEvent);
			}
		}

		const processed = end - 1;
		const percent = Math.min(100, Math.round((processed / totalRows) * 100));
		if (onProgress) onProgress(percent);

		await new Promise((r) => requestAnimationFrame(r));
	}

	return result;
}

export function formatDate(d: Date): string {
	if (!d || isNaN(d.getTime())) return '';
	const yyyy = d.getFullYear();
	const mm = String(d.getMonth() + 1).padStart(2, '0');
	const dd = String(d.getDate()).padStart(2, '0');
	return `${yyyy}-${mm}-${dd}`;
}

export function formatDateForDisplay(d: Date): string {
	if (!d || isNaN(d.getTime())) return '';
	const yyyy = d.getFullYear();
	const mmm = d.toLocaleString('default', { month: 'short' });
	const dd = String(d.getDate()).padStart(2, '0');
	return `${dd} ${mmm} ${yyyy}`;
}

// Optimized: Pre-group patient data by ID
export function groupPatientData(events: PatientEvent[]): Map<string, PatientEvent[]> {
	const grouped = new Map<string, PatientEvent[]>();

	for (const event of events) {
		const existing = grouped.get(event.patientID);
		if (existing) {
			existing.push(event);
		} else {
			grouped.set(event.patientID, [event]);
		}
	}

	// Pre-sort each patient's events once
	for (const [, events] of grouped) {
		events.sort((a, b) => a.admission.getTime() - b.admission.getTime());
	}

	return grouped;
}

// Optimized daysBetween - avoid repeated Date object creation
export function daysBetween(start: Date, end: Date, calcType: string): number {
	let s = new Date(start);
	let e = new Date(end);

	if (calcType === 'days') {
		// Push discharge to end of day for full-day count
		e.setHours(23, 59, 59, 999);
		const diff = (e.getTime() - s.getTime()) / 86400000;
		return Math.ceil(diff); // round up
	} else if (calcType === 'nights') {
		// Count nights: midnight to midnight
		s.setHours(0, 0, 0, 0);
		e.setHours(0, 0, 0, 0);
		const diff = (e.getTime() - s.getTime()) / 86400000;
		return Math.floor(diff); // round down
	} else {
		// exact
		const diff = (e.getTime() - s.getTime()) / 86400000;
		return diff;
	}
}

// Optimized mergeOverlaps - events already sorted
export function mergeOverlaps(
	events: PatientEvent[],
	daohStart: Date,
	daohEnd: Date,
	mingapHours: number = 12
): PatientEvent[] {
	if (events.length === 0) return [];

	const daohStartMs = daohStart.getTime();
	const daohEndMs = daohEnd.getTime();
	const mingapMs = mingapHours * 3600000;

	// Filter to relevant period - events are already sorted
	const relevant: PatientEvent[] = [];
	for (const event of events) {
		if (event.discharge.getTime() >= daohStartMs && event.admission.getTime() <= daohEndMs) {
			const clippedEvent = { ...event };
			// Clip admission to index date if it starts earlier
			if (clippedEvent.admission.getTime() < daohStartMs) {
				clippedEvent.admission = new Date(daohStartMs);
			}
			relevant.push(clippedEvent);
		}
	}

	if (relevant.length === 0) return [];

	const merged: PatientEvent[] = [];
	let current = { ...relevant[0] };
	let currentDischargeMs = current.discharge.getTime();

	for (let i = 1; i < relevant.length; i++) {
		const next = relevant[i];
		const nextAdmissionMs = next.admission.getTime();
		const gapMs = nextAdmissionMs - currentDischargeMs;

		if (nextAdmissionMs <= currentDischargeMs || gapMs <= mingapMs) {
			// Merge
			const nextDischargeMs = next.discharge.getTime();
			if (nextDischargeMs > currentDischargeMs) {
				current.discharge = next.discharge;
				currentDischargeMs = nextDischargeMs;
			}
		} else {
			// No overlap - push current and start new
			merged.push(current);
			current = { ...next };
			currentDischargeMs = current.discharge.getTime();
		}
	}
	merged.push(current);

	return merged;
}

// Optimized DAOH calculation
export function calculateDAOHForPatient(
	patientEvents: PatientEvent[], // already sorted
	indexEntry: IndexEntry,
	calcType: 'days' | 'nights' | 'exact',
	daohPeriod: number,
	zeroIfDead: boolean = false,
	mingapHours: number = 12
) {
	const daohStartMs = indexEntry.indexDate.getTime();
	const daohEndMs = daohStartMs + (daohPeriod - 1) * 86400000;
	const daohEnd = new Date(daohEndMs);

	// Find earliest death date - single pass
	let dodMs = Infinity;
	for (const event of patientEvents) {
		if (event.dod) {
			const eventDodMs = event.dod.getTime();
			if (!isNaN(eventDodMs) && eventDodMs < dodMs) {
				dodMs = eventDodMs;
			}
		}
	}
	const dod = dodMs < Infinity ? new Date(dodMs) : null;

	// Merge overlapping hospital stays
	const merged = mergeOverlaps(patientEvents, indexEntry.indexDate, daohEnd, mingapHours);

	// Calculate total days in hospital - single pass
	let dih = 0;
	for (const stay of merged) {
		dih += daysBetween(stay.admission, stay.discharge, calcType);
	}

	// Calculate days dead
	let dd = 0;
	if (dod && dodMs <= daohEndMs) {
		dd = daysBetween(dod, daohEnd, calcType);
	}

	// Calculate overlap - single pass
	let overlap = 0;
	if (dod && dodMs <= daohEndMs) {
		for (const stay of merged) {
			if (stay.discharge.getTime() >= dodMs) {
				overlap += daysBetween(dod, stay.discharge, calcType);
			}
		}
	}

	// Calculate DAOH
	let daoh = daohPeriod - dih - dd + overlap;

	if (zeroIfDead && dod && dodMs <= daohEndMs) {
		daoh = 0;
	}

	daoh = Math.max(0, daoh);

	return {
		Nadmins: merged.length,
		dih: Math.round(dih * 100) / 100,
		dd: Math.round(dd * 100) / 100,
		overlap: Math.round(overlap * 100) / 100,
		daoh: Math.round(daoh * 100) / 100,
		daohPC: daohPeriod > 0 ? Math.round((100 * daoh) / daohPeriod) : 0
	};
}

// Optimized batch calculation with pre-grouped data
export async function calculateDAOHBatch(
	groupedData: Map<string, PatientEvent[]>,
	indexData: IndexEntry[],
	settings: {
		calcType: 'days' | 'nights' | 'exact';
		daohPeriod: number;
		zeroIfDead: boolean;
		mingapHours: number;
	},
	onProgress?: (percent: number) => void
): Promise<DAOHResult[]> {
	const results: DAOHResult[] = [];
	const total = indexData.length;
	const batchSize = 50;

	for (let i = 0; i < total; i += batchSize) {
		const end = Math.min(i + batchSize, total);

		for (let j = i; j < end; j++) {
			const idx = indexData[j];
			const patientEvents = groupedData.get(idx.patientID) || [];

			const res = calculateDAOHForPatient(
				patientEvents,
				idx,
				settings.calcType,
				settings.daohPeriod,
				settings.zeroIfDead,
				settings.mingapHours
			);

			results.push({
				patientID: idx.patientID,
				indexDate: formatDate(idx.indexDate),
				Nadmins: res.Nadmins,
				dih: res.dih,
				dd: res.dd,
				daoh: res.daoh,
				daohPC: res.daohPC
			});
		}

		if (onProgress) {
			onProgress(Math.round((end / total) * 100));
		}

		if (i % 100 === 0) {
			await new Promise((resolve) => setTimeout(resolve, 0));
		}
	}

	return results;
}

// Generate default index dates with progress
export async function generateDefaultIndexDates(
	patientData: PatientEvent[],
	onProgress?: (percent: number) => void
): Promise<IndexEntry[]> {
	if (patientData.length === 0) return [];

	const patientMap = new Map<string, PatientEvent[]>();
	for (const e of patientData) {
		const pid = e.patientID;
		let arr = patientMap.get(pid);
		if (!arr) {
			arr = [];
			patientMap.set(pid, arr);
		}
		arr.push(e);
	}

	const patients = [...patientMap.keys()];
	const total = patients.length;
	const result: IndexEntry[] = [];

	const batchSize = 80;

	for (let start = 0; start < total; start += batchSize) {
		const end = Math.min(start + batchSize, total);

		for (let i = start; i < end; i++) {
			const pid = patients[i];
			const events = patientMap.get(pid)!;
			if (events.length === 0) continue;

			let minDate = events[0].admission;
			for (let j = 1; j < events.length; j++) {
				if (events[j].admission < minDate) minDate = events[j].admission;
			}
			result.push({ patientID: pid, indexDate: minDate });
		}

		const percent = Math.round((end / total) * 100);
		if (onProgress) onProgress(percent);

		await new Promise((resolve) => requestAnimationFrame(resolve));
	}

	return result;
}
