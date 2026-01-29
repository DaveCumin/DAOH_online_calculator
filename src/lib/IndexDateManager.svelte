<script lang="ts">
	import { formatDate, parseDateFlexible, type DateFormat } from '$lib/utils.svelte.js';
	import type { IndexEntry } from '$lib/types';

	interface Props {
		patientData: any[];
		dateFormat: DateFormat;
		onIndexGenerated: (indexData: IndexEntry[]) => void;
	}

	let { patientData, dateFormat, onIndexGenerated }: Props = $props();

	type IndexMethod = 'first-admission' | 'same-date' | 'upload';

	let selectedMethod: IndexMethod = $state('first-admission');
	let sameDateValue = $state(formatDate(new Date()));
	let uploadFile: HTMLInputElement;
	let showUploadMapper = $state(false);
	let uploadHeaders: string[] = $state([]);
	let uploadText = $state('');
	let isProcessing = $state(false);

	async function handleGenerate() {
		if (selectedMethod === 'first-admission') {
			await generateFirstAdmissionDates();
		} else if (selectedMethod === 'same-date') {
			generateSameDate();
		}
	}

	async function generateFirstAdmissionDates() {
		isProcessing = true;

		const patientMap = new Map<string, any[]>();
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
		const result: IndexEntry[] = [];

		for (const pid of patients) {
			const events = patientMap.get(pid)!;
			if (events.length === 0) continue;

			let minDate = events[0].admission;
			for (let j = 1; j < events.length; j++) {
				if (events[j].admission < minDate) minDate = events[j].admission;
			}
			result.push({ patientID: pid, indexDate: minDate });
		}

		isProcessing = false;
		onIndexGenerated(result);
	}

	function generateSameDate() {
		if (!sameDateValue) return;

		isProcessing = true;

		const uniquePatients = [...new Set(patientData.map((d) => d.patientID))];
		const indexDate = new Date(sameDateValue);

		const result: IndexEntry[] = uniquePatients.map((pid) => ({
			patientID: pid,
			indexDate: indexDate
		}));

		isProcessing = false;
		onIndexGenerated(result);
	}

	async function handleUploadFile(e: Event) {
		const file = (e.target as HTMLInputElement).files?.[0];
		if (!file) return;

		uploadText = await file.text();
		const lines = uploadText.trim().split(/\r?\n/);
		uploadHeaders = lines[0].split(',').map((h) => h.trim());
		showUploadMapper = true;
	}

	function handleUploadMapping(mapping: { patientID: string; indexDate: string }) {
		isProcessing = true;
		showUploadMapper = false;

		const lines = uploadText.trim().split(/\r?\n/);
		const headers = lines[0].split(',').map((h) => h.trim());

		const headerIndex: Record<string, number> = {};
		headers.forEach((h, i) => (headerIndex[h] = i));

		// Use a Map to store unique patient-date combinations
		const uniqueEntries = new Map<string, IndexEntry>();

		for (let i = 1; i < lines.length; i++) {
			const line = lines[i];
			if (!line.trim()) continue;

			const values = line.split(',').map((v) => v.trim());
			const patientID = values[headerIndex[mapping.patientID]] || '';
			const dateStr = values[headerIndex[mapping.indexDate]] || '';

			if (patientID && dateStr) {
				const indexDate = parseDateFlexible(dateStr, dateFormat);
				if (!isNaN(indexDate.getTime())) {
					// Use patientID as key to ensure uniqueness per patient
					// If patient appears multiple times, keep the first occurrence
					if (!uniqueEntries.has(patientID)) {
						uniqueEntries.set(patientID, { patientID, indexDate });
					}
				}
			}
		}

		// Convert Map to array
		const result: IndexEntry[] = Array.from(uniqueEntries.values());

		isProcessing = false;
		onIndexGenerated(result);
	}

	let uploadMapping = $state({ patientID: '', indexDate: '' });

	// Auto-detect columns when headers change
	$effect(() => {
		if (uploadHeaders.length > 0) {
			const lowerHeaders = uploadHeaders.map((h) => h.toLowerCase());

			const patientIdIdx = lowerHeaders.findIndex(
				(h) => h.includes('patient') || h.includes('ptid') || h.includes('id') || h.includes('mrn')
			);
			if (patientIdIdx >= 0) uploadMapping.patientID = uploadHeaders[patientIdIdx];

			const indexDateIdx = lowerHeaders.findIndex((h) => h.includes('index') || h.includes('date'));
			if (indexDateIdx >= 0) uploadMapping.indexDate = uploadHeaders[indexDateIdx];
		}
	});
</script>

<div class="index-manager">
	<div class="method-selector">
		<label class="radio-option">
			<input type="radio" bind:group={selectedMethod} value="first-admission" />
			<span>1st Admission</span>
		</label>

		<label class="radio-option">
			<input type="radio" bind:group={selectedMethod} value="same-date" />
			<span>Same Date for All</span>
		</label>

		<label class="radio-option">
			<input type="radio" bind:group={selectedMethod} value="upload" />
			<span>Upload Index Dates</span>
		</label>
	</div>

	{#if selectedMethod === 'same-date'}
		<div class="date-input-section">
			<label>
				Select Index Date:
				<input type="date" bind:value={sameDateValue} />
			</label>
		</div>
	{/if}

	{#if selectedMethod === 'upload'}
		<div class="upload-section">
			<input type="file" accept=".csv" bind:this={uploadFile} onchange={handleUploadFile} />
		</div>
	{/if}

	{#if selectedMethod !== 'upload'}
		<button
			onclick={handleGenerate}
			disabled={isProcessing || (selectedMethod === 'same-date' && !sameDateValue)}
			class="generate-btn"
		>
			{isProcessing ? 'Generating...' : 'Generate Index Dates'}
		</button>
	{/if}
</div>

{#if showUploadMapper}
	<div class="modal-backdrop">
		<div class="modal">
			<h3>Map Index Date Columns</h3>
			<p class="help-text">Map your CSV columns to the required fields:</p>

			<div class="form-group">
				<label for="patientID">
					Patient ID <span class="required">*</span>
				</label>
				<select id="patientID" bind:value={uploadMapping.patientID}>
					<option value="">-- Select Column --</option>
					{#each uploadHeaders as header}
						<option value={header}>{header}</option>
					{/each}
				</select>
			</div>

			<div class="form-group">
				<label for="indexDate">
					Index Date <span class="required">*</span>
				</label>
				<select id="indexDate" bind:value={uploadMapping.indexDate}>
					<option value="">-- Select Column --</option>
					{#each uploadHeaders as header}
						<option value={header}>{header}</option>
					{/each}
				</select>
			</div>

			<div class="button-group">
				<button
					onclick={() => {
						showUploadMapper = false;
						uploadFile.value = '';
					}}
					class="btn-cancel"
				>
					Cancel
				</button>
				<button
					onclick={() => handleUploadMapping(uploadMapping)}
					disabled={!uploadMapping.patientID || !uploadMapping.indexDate}
					class="btn-confirm"
				>
					Confirm Mapping
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.index-manager {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.method-selector {
		display: flex;
		gap: 1rem;
		flex-wrap: wrap;
	}

	.radio-option {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 1rem;
		border: 2px solid #ddd;
		border-radius: 6px;
		cursor: pointer;
		transition: all 0.2s;
		background: white;
	}

	.radio-option:hover {
		border-color: #3498db;
		background: #f8f9fa;
	}

	.radio-option:has(input:checked) {
		border-color: #3498db;
		background: #e3f2fd;
	}

	.radio-option input[type='radio'] {
		cursor: pointer;
		width: auto;
		margin: 0;
	}

	.radio-option span {
		font-weight: 500;
		color: #555;
	}

	.date-input-section,
	.upload-section {
		padding: 1rem;
		background: #f8f9fa;
		border-radius: 6px;
	}

	.date-input-section label {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.date-input-section input[type='date'] {
		padding: 0.6rem;
		border: 1px solid #ddd;
		border-radius: 4px;
		font-size: 1rem;
	}

	.upload-section input[type='file'] {
		width: 100%;
	}

	.generate-btn {
		width: 100%;
		background-color: #3498db;
		color: white;
		padding: 0.7rem;
		border: none;
		border-radius: 6px;
		font-size: 1rem;
		font-weight: 600;
		cursor: pointer;
		transition: background-color 0.2s;
	}

	.generate-btn:hover:not(:disabled) {
		background-color: #2980b9;
	}

	.generate-btn:disabled {
		background-color: #bdc3c7;
		cursor: not-allowed;
	}

	/* Modal styles */
	.modal-backdrop {
		position: fixed;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		background: rgba(0, 0, 0, 0.5);
		display: flex;
		justify-content: center;
		align-items: center;
		z-index: 1000;
	}

	.modal {
		background: white;
		border-radius: 8px;
		padding: 2rem;
		max-width: 500px;
		width: 90%;
		box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
	}

	h3 {
		margin: 0 0 1rem 0;
		color: #2c3e50;
		font-size: 1.5rem;
	}

	.help-text {
		color: #666;
		margin-bottom: 1.5rem;
	}

	.form-group {
		margin-bottom: 1.5rem;
	}

	.form-group label {
		display: block;
		margin-bottom: 0.5rem;
		color: #555;
		font-weight: 500;
	}

	.required {
		color: #e74c3c;
	}

	select {
		width: 100%;
		padding: 0.6rem;
		border: 1px solid #ddd;
		border-radius: 4px;
		font-size: 1rem;
		background: white;
	}

	.button-group {
		display: flex;
		gap: 1rem;
		margin-top: 2rem;
	}

	.button-group button {
		flex: 1;
		padding: 0.7rem;
		border: none;
		border-radius: 4px;
		font-size: 1rem;
		font-weight: 500;
		cursor: pointer;
		transition: background-color 0.2s;
	}

	.btn-cancel {
		background: #95a5a6;
		color: white;
	}

	.btn-cancel:hover {
		background: #7f8c8d;
	}

	.btn-confirm {
		background: #3498db;
		color: white;
	}

	.btn-confirm:hover:not(:disabled) {
		background: #2980b9;
	}

	.btn-confirm:disabled {
		background: #bdc3c7;
		cursor: not-allowed;
	}
</style>
