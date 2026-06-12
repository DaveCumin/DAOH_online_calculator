<script lang="ts">
	import {
		parseCSV,
		parseCSVHeaders,
		formatDate,
		formatDateForDisplay,
		groupPatientData,
		calculateDAOHBatch,
		generateDefaultIndexDates,
		type DateFormat
	} from '$lib/utils.svelte.js';
	import type { PatientEvent, IndexEntry, DAOHResult, CalculationSettings } from '$lib/types';
	import HeaderMapper from '$lib/HeaderMapper.svelte';
	import DAOHStatistics from '$lib/DAOHStatistics.svelte';
	import IndexDateManager from '$lib/IndexDateManager.svelte';

	// State variables
	let patientData: PatientEvent[] = $state([]);
	let groupedPatientData: Map<string, PatientEvent[]> = $state(new Map());
	let indexData: IndexEntry[] = $state([]);
	let results: DAOHResult[] = $state([]);
	let editingPatientId = $state(null);

	let settings = $state<CalculationSettings>({
		daohPeriod: 90,
		calcType: 'days',
		zeroIfDead: false
	});

	let mingapHours = $state(12);
	let dateFormat: DateFormat = $state('dmy');

	let itemsPerPage = $state(20);
	let currentPageIndex = $state(1);
	let currentPageResults = $state(1);

	// New: pagination for previews
	let currentPreviewDataPage = $state(1);
	let currentPreviewIndexPage = $state(1);
	const previewItemsPerPage = $state(5);

	let fileInput: HTMLInputElement;

	let parseProgress = $state(0);
	let isParsing = $state(false);

	let isGeneratingIndex = $state(false);
	let indexProgress = $state(0);

	let calcProgress = $state(0);
	let isCalculating = $state(false);

	let theFile = $state();
	let csvHeaders: string[] = $state([]);
	let showHeaderMapper = $state(false);

	// Help panel visibility
	let showSettingsHelp = $state(false);
	let showEventHelp = $state(false);
	let showIndexHelp = $state(false);

	let columnMapping = $state<{
		patientID: string;
		admission: string;
		discharge: string;
		dod?: string;
	} | null>(null);

	async function handleFileChange(e: Event) {
		const file = (e.target as HTMLInputElement).files?.[0];
		if (!file) return;

		theFile = file;

		// Read and parse headers
		const text = await file.text();
		csvHeaders = parseCSVHeaders(text);

		// Show header mapper
		showHeaderMapper = true;
	}

	function handleHeaderMappingConfirm(mapping: {
		patientID: string;
		admission: string;
		discharge: string;
		dod?: string;
	}) {
		columnMapping = mapping;
		showHeaderMapper = false;
		dealWithData();
	}

	function handleHeaderMappingCancel() {
		showHeaderMapper = false;
		theFile = null;
		if (fileInput) fileInput.value = '';
	}

	async function dealWithData() {
		if (!theFile || !columnMapping) return;

		//reset the index and results
		indexData = [];
		results = [];
		patientData = [];

		// Now read in new data
		isParsing = true;
		parseProgress = 0;

		const text = await theFile.text();

		// Parse with real progress
		patientData = await parseCSV(text, dateFormat, columnMapping, (pct) => {
			parseProgress = pct;
		});

		// Pre-group and sort patient data once
		groupedPatientData = groupPatientData(patientData);
		isParsing = false;

		// Auto-generate index dates after loading data
		await regenerateIndex();
	}

	// Derived paginated data
	const paginatedIndex = $derived(
		indexData.slice((currentPageIndex - 1) * itemsPerPage, currentPageIndex * itemsPerPage)
	);
	const paginatedResults = $derived(
		results.slice((currentPageResults - 1) * itemsPerPage, currentPageResults * itemsPerPage)
	);

	// New: paginated previews
	const paginatedPreviewData = $derived(
		patientData.slice(
			(currentPreviewDataPage - 1) * previewItemsPerPage,
			currentPreviewDataPage * previewItemsPerPage
		)
	);

	const paginatedPreviewIndex = $derived(
		indexData.slice(
			(currentPreviewIndexPage - 1) * previewItemsPerPage,
			currentPreviewIndexPage * previewItemsPerPage
		)
	);

	const totalPreviewDataPages = $derived(Math.ceil(patientData.length / previewItemsPerPage));
	const totalPreviewIndexPages = $derived(Math.ceil(indexData.length / previewItemsPerPage));

	const totalIndexPages = $derived(Math.ceil(indexData.length / itemsPerPage));
	const totalResultsPages = $derived(Math.ceil(results.length / itemsPerPage));

	async function changedSetting() {
		if (patientData.length > 0 && indexData.length > 0) {
			await calculateDAOH();
		}
	}

	async function calculateDAOH() {
		if (patientData.length === 0 || indexData.length === 0) return;

		isCalculating = true;
		calcProgress = 0;

		results = await calculateDAOHBatch(
			groupedPatientData,
			indexData,
			{
				calcType: settings.calcType,
				daohPeriod: settings.daohPeriod,
				zeroIfDead: settings.zeroIfDead,
				mingapHours: mingapHours
			},
			(pct) => {
				calcProgress = pct;
			}
		);

		isCalculating = false;
		calcProgress = 0;
		currentPageResults = 1;
	}

	async function regenerateIndex() {
		if (patientData.length === 0) return;

		isGeneratingIndex = true;
		indexProgress = 0;

		indexData = await generateDefaultIndexDates(patientData, (pct) => {
			indexProgress = pct;
		});

		isGeneratingIndex = false;
		currentPageIndex = 1;

		// Automatically trigger calculation after index is (re)generated
		if (indexData.length > 0) {
			await calculateDAOH();
		}
	}

	function handleIndexGenerated(newIndexData: IndexEntry[]) {
		indexData = newIndexData;
		currentPageIndex = 1;
		currentPreviewIndexPage = 1;

		// Auto-calculate DAOH when index dates are set / changed
		if (indexData.length > 0) {
			calculateDAOH();
		} else {
			results = [];
		}
	}

	function downloadResults() {
		if (results.length === 0) return;

		const headers = ['PatientID', 'IndexDate', 'Nadmins', 'DIH', 'DD', 'DAOH', 'DAOH(%)'];
		const csvRows = results.map((r) => [
			r.patientID,
			r.indexDate,
			r.Nadmins,
			r.dih,
			r.dd,
			r.daoh,
			r.daohPC
		]);

		let csvContent = headers.join(',') + '\n';
		csvContent += csvRows.map((row) => row.join(',')).join('\n');

		const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = `daoh_results_${new Date().toISOString().slice(0, 10)}.csv`;
		link.click();
		URL.revokeObjectURL(link.href);
	}

	$effect(() => {
		if (!isParsing) parseProgress = 0;
		if (!isCalculating) calcProgress = 0;
	});
</script>

{#if showHeaderMapper}
	<HeaderMapper
		headers={csvHeaders}
		onConfirm={handleHeaderMappingConfirm}
		onCancel={handleHeaderMappingCancel}
	/>
{/if}

<main>
	<h1>Days Alive and Out of Hospital (DAOH) Calculator</h1>

	<div class="grid-container">
		<!-- Settings Box -->
		<div class="box settings-box">
			<div class="section-header">
				<h3>Settings</h3>
				<button
					type="button"
					class="help-btn"
					aria-expanded={showSettingsHelp}
					aria-label="Show help for settings"
					title="What do these settings mean?"
					onclick={() => (showSettingsHelp = !showSettingsHelp)}
				>
					?
				</button>
			</div>

			{#if showSettingsHelp}
				<div class="help-panel" role="region" aria-label="Settings help">
					<p>
						<strong>DAOH Period (days):</strong> The window over which DAOH is calculated, starting at
						each patient's index date. Typical values are 30, 90, 180, or 365 days.
					</p>
					<p>
						<strong>Merge gap threshold (hours):</strong> Admissions separated by less than this gap are
						merged into a single hospital stay (e.g. a re-admission within 12 h is counted as one episode).
					</p>
					<p><strong>Calculation Type:</strong></p>
					<ul>
						<li>
							<em>Days</em>: counts each calendar day touched by an admission (both admission and
							discharge days count).
						</li>
						<li><em>Nights</em>: counts only nights spent in hospital (midnight crossings).</li>
						<li><em>Exact</em>: uses precise time between admission and discharge.</li>
					</ul>
					<p>
						<strong>Set DAOH=0 if patient died:</strong> When ticked, deceased patients are assigned DAOH
						= 0 for the whole period instead of partial credit up to the date of death.
					</p>
				</div>
			{/if}

			<div class="form-group">
				<label>
					DAOH Period (days):
					<input type="number" bind:value={settings.daohPeriod} min="1" oninput={changedSetting} />
				</label>
			</div>

			<div class="form-group">
				<label>
					Merge gap threshold (hours):
					<input
						type="number"
						bind:value={mingapHours}
						min="0"
						step="0.5"
						oninput={changedSetting}
					/>
				</label>
				<small>(0 = only merge on overlap)</small>
			</div>

			<div class="form-group">
				<label>
					Calculation Type:
					<select bind:value={settings.calcType} onchange={changedSetting}>
						<option value="days">Days</option>
						<option value="nights">Nights</option>
						<option value="exact">Exact</option>
					</select>
				</label>
			</div>

			<div class="form-group checkbox">
				<label>
					<input type="checkbox" bind:checked={settings.zeroIfDead} onchange={changedSetting} />
					Set DAOH=0 if patient died
				</label>
			</div>
		</div>

		<!-- Upload CSV Box -->
		<div class="box upload-box">
			<div class="section-header">
				<h3>Event data</h3>
				<button
					type="button"
					class="help-btn"
					aria-expanded={showEventHelp}
					aria-label="Show help for event data"
					title="What format should the event data be in?"
					onclick={() => (showEventHelp = !showEventHelp)}
				>
					?
				</button>
			</div>

			{#if showEventHelp}
				<div class="help-panel" role="region" aria-label="Event data help">
					<p>
						Upload a CSV of hospital admission events. One row per admission episode; multiple rows
						per patient are expected.
					</p>
					<p><strong>Required columns</strong> (you'll map them after upload):</p>
					<ul>
						<li><strong>Patient ID:</strong> unique identifier per patient.</li>
						<li><strong>Admission date:</strong> when the patient was admitted.</li>
						<li><strong>Discharge date:</strong> when the patient was discharged.</li>
						<li>
							<strong>Date of death</strong> (optional): used together with the "Set DAOH=0 if patient
							died" setting.
						</li>
					</ul>
					<p><strong>Date format</strong> (must match what's in the CSV):</p>
					<ul>
						<li><em>D/M/Y</em>: e.g. 25/12/2024</li>
						<li><em>M/D/Y</em>: e.g. 12/25/2024</li>
						<li><em>Y-M-D</em>: e.g. 2024-12-25 (ISO)</li>
					</ul>
					<p>
						Separators may be <code>/</code>, <code>-</code>, or <code>.</code>. Empty date-of-death
						cells are treated as "still alive".
					</p>
				</div>
			{/if}

			<div class="form-group">
				<label>
					Date format:
					<select bind:value={dateFormat} onchange={dealWithData} disabled={!columnMapping}>
						<option value="dmy">D/M/Y</option>
						<option value="mdy">M/D/Y</option>
						<option value="ymd">Y-M-D</option>
					</select>
				</label>
			</div>

			<div class="form-group">
				<input type="file" accept=".csv" bind:this={fileInput} onchange={handleFileChange} />
			</div>

			{#if isParsing}
				<div class="progress">
					<label>Parsing CSV… {parseProgress}%</label>
					<progress value={parseProgress} max="100"></progress>
				</div>
			{/if}

			{#if patientData.length > 0}
				<div class="data-preview">
					<h4>Data Preview ({patientData.length} rows)</h4>

					<div class="table-container">
						<table class="preview-table">
							<thead>
								<tr>
									<th>PatientID</th>
									<th>Admission</th>
									<th>Discharge</th>
									<th>DOD</th>
								</tr>
							</thead>
							<tbody>
								{#each paginatedPreviewData as row}
									<tr>
										<td>{row.patientID}</td>
										<td>{formatDateForDisplay(row.admission)}</td>
										<td>{formatDateForDisplay(row.discharge)}</td>
										<td>{row.dod ? formatDateForDisplay(row.dod) : '—'}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>

					{#if totalPreviewDataPages > 1}
						<div class="preview-pagination">
							<button
								disabled={currentPreviewDataPage === 1}
								onclick={() => (currentPreviewDataPage = Math.max(1, currentPreviewDataPage - 1))}
							>
								Prev
							</button>
							<span>Page {currentPreviewDataPage} of {totalPreviewDataPages}</span>
							<button
								disabled={currentPreviewDataPage === totalPreviewDataPages}
								onclick={() =>
									(currentPreviewDataPage = Math.min(
										totalPreviewDataPages,
										currentPreviewDataPage + 1
									))}
							>
								Next
							</button>
						</div>
					{/if}

					{#if patientData.length > previewItemsPerPage}
						<small class="preview-note"
							>Showing page {currentPreviewDataPage} ({paginatedPreviewData.length} rows) of {patientData.length}
							total</small
						>
					{/if}
				</div>
			{/if}
		</div>

		<!-- Index Dates Box -->
		<div class="box index-box">
			<div class="section-header">
				<h3>Index Dates</h3>
				<button
					type="button"
					class="help-btn"
					aria-expanded={showIndexHelp}
					aria-label="Show help for index dates"
					title="What is an index date and what are the options?"
					onclick={() => (showIndexHelp = !showIndexHelp)}
				>
					?
				</button>
			</div>

			{#if showIndexHelp}
				<div class="help-panel" role="region" aria-label="Index dates help">
					<p>
						The <strong>index date</strong> is the anchor from which DAOH is measured for each patient.
						Each patient gets exactly one index date.
					</p>
					<p><strong>Generation options:</strong></p>
					<ul>
						<li>
							<strong>1st Admission:</strong> automatically uses each patient's earliest admission date
							in the uploaded event data.
						</li>
						<li>
							<strong>Same Date for All:</strong> applies a single chosen calendar date to every patient
							(useful for fixed cohort start dates).
						</li>
						<li>
							<strong>Upload Index Dates:</strong> provide your own CSV with at least a Patient ID column
							and an Index Date column; you'll map the columns after upload. If a patient appears more
							than once, only the first occurrence is kept. Dates are parsed using the date format selected
							in the Event data section.
						</li>
					</ul>
					<p>
						After generation, you can edit any individual index date by clicking the pencil icon in
						the preview table; results will recalculate automatically.
					</p>
				</div>
			{/if}

			{#if patientData.length > 0}
				<IndexDateManager {patientData} {dateFormat} onIndexGenerated={handleIndexGenerated} />

				{#if indexData.length > 0}
					<div class="data-preview">
						<h4>Index Preview ({indexData.length} patients)</h4>

						<div class="table-container">
							<table class="preview-table">
								<thead>
									<tr>
										<th>PatientID</th>
										<th>Index Date</th>
									</tr>
								</thead>
								<tbody>
									{#each paginatedPreviewIndex as entry}
										<tr>
											<td>{entry.patientID}</td>
											<td class="date-cell">
												{#if editingPatientId === entry.patientID}
													<input
														type="date"
														class="date-input"
														value={formatDate(entry.indexDate)}
														autofocus
														onkeydown={(e) => {
															if (e.key === 'Enter') {
																const val = e.currentTarget.value;
																if (val) {
																	const found = indexData.find(
																		(d) => d.patientID === entry.patientID
																	);
																	if (found) {
																		found.indexDate = new Date(val);
																		entry.indexDate = found.indexDate;
																	}
																	calculateDAOH(); // <--- trigger recalc here too
																}
																editingPatientId = null;
															}
														}}
													/>
												{:else}
													<span class="date-display">
														{formatDateForDisplay(entry.indexDate)}
														<button
															class="edit-btn"
															style="padding:0; background:none; border:none; cursor:pointer;"
															title="Edit date"
															onclick={() => (editingPatientId = entry.patientID)}
														>
															✏️
														</button>
													</span>
												{/if}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>

						{#if totalPreviewIndexPages > 1}
							<div class="preview-pagination">
								<button
									disabled={currentPreviewIndexPage === 1}
									onclick={() =>
										(currentPreviewIndexPage = Math.max(1, currentPreviewIndexPage - 1))}
								>
									Prev
								</button>
								<span>Page {currentPreviewIndexPage} of {totalPreviewIndexPages}</span>
								<button
									disabled={currentPreviewIndexPage === totalPreviewIndexPages}
									onclick={() =>
										(currentPreviewIndexPage = Math.min(
											totalPreviewIndexPages,
											currentPreviewIndexPage + 1
										))}
								>
									Next
								</button>
							</div>
						{/if}

						{#if indexData.length > previewItemsPerPage}
							<small class="preview-note"
								>Showing page {currentPreviewIndexPage} ({paginatedPreviewIndex.length} rows) of {indexData.length}
								total</small
							>
						{/if}
					</div>
				{/if}
			{:else}
				<p class="placeholder-text">Upload CSV data to generate index dates</p>
			{/if}
		</div>
	</div>

	<!-- Calculate Button -->
	{#if indexData.length > 0}
		<div class="calculate-section">
			{#if isCalculating}
				<div class="progress-container">
					<div>Calculating DAOH for {indexData.length} patients...</div>
					<progress value={calcProgress} max="100"></progress>
					<span>{calcProgress}%</span>
				</div>
			{/if}
		</div>
	{/if}

	<!-- Results Box (Full Width) -->
	{#if results.length > 0}
		<div class="box results-box">
			<div class="results-header">
				<h3>Results ({results.length} patients)</h3>
				<button onclick={downloadResults} class="download-btn">Download CSV</button>
			</div>

			<!-- Statistics Section -->
			<DAOHStatistics {results} />

			<div class="pagination">
				<span>Page {currentPageResults} of {totalResultsPages}</span>
				<div class="pagination-buttons">
					<button
						onclick={() => (currentPageResults = Math.max(1, currentPageResults - 1))}
						disabled={currentPageResults === 1}
						class="pagination-btn"
					>
						← Prev
					</button>
					<button
						onclick={() =>
							(currentPageResults = Math.min(totalResultsPages, currentPageResults + 1))}
						disabled={currentPageResults === totalResultsPages}
						class="pagination-btn"
					>
						Next →
					</button>
				</div>
			</div>

			<div class="table-container">
				<table class="results-table">
					<thead>
						<tr>
							<th>PatientID</th>
							<th>IndexDate</th>
							<th>Nadmins</th>
							<th>DIH</th>
							<th>DD</th>
							<th>DAOH</th>
							<th>DAOH (%)</th>
						</tr>
					</thead>
					<tbody>
						{#each paginatedResults as r}
							<tr>
								<td>{r.patientID}</td>
								<td>{r.indexDate}</td>
								<td>{r.Nadmins}</td>
								<td>{r.dih}</td>
								<td>{r.dd}</td>
								<td class="highlight">{r.daoh}</td>
								<td class="highlight">{r.daohPC.toFixed(2)}%</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}
</main>

<style>
	/* ... existing styles ... */

	.preview-pagination {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 1rem;
		margin: 1rem 0;
		font-size: 0.9rem;
	}

	.preview-pagination button {
		padding: 0.4rem 0.9rem;
		font-size: 0.85rem;
	}

	.preview-pagination button:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	main {
		font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
		margin: 0 auto;
		padding: 2rem;
		max-width: 1400px;
	}

	h1 {
		font-size: 2rem;
		margin-bottom: 2rem;
		color: #2c3e50;
		text-align: center;
	}

	h3 {
		font-size: 1.3rem;
		margin: 0 0 1rem 0;
		color: #34495e;
		border-bottom: 2px solid #3498db;
		padding-bottom: 0.5rem;
	}

	.section-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		border-bottom: 2px solid #3498db;
		margin-bottom: 1rem;
		padding-bottom: 0.5rem;
	}

	.section-header h3 {
		margin: 0;
		border-bottom: none;
		padding-bottom: 0;
		flex: 1;
	}

	.help-btn {
		flex: 0 0 auto;
		width: 1.75rem;
		height: 1.75rem;
		padding: 0;
		border-radius: 50%;
		background-color: #ecf0f1;
		color: #34495e;
		border: 1px solid #bdc3c7;
		font-weight: 700;
		font-size: 1rem;
		line-height: 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition:
			background-color 0.2s ease,
			color 0.2s ease,
			border-color 0.2s ease;
	}

	.help-btn:hover {
		background-color: #3498db;
		color: white;
		border-color: #3498db;
	}

	.help-btn[aria-expanded='true'] {
		background-color: #3498db;
		color: white;
		border-color: #2980b9;
	}

	.help-panel {
		background: #f4faff;
		border: 1px solid #c8e0f4;
		border-left: 4px solid #3498db;
		border-radius: 4px;
		padding: 0.75rem 1rem;
		margin-bottom: 1rem;
		font-size: 0.9rem;
		color: #34495e;
		line-height: 1.45;
	}

	.help-panel p {
		margin: 0 0 0.5rem 0;
	}

	.help-panel p:last-child {
		margin-bottom: 0;
	}

	.help-panel ul {
		margin: 0 0 0.5rem 1.25rem;
		padding: 0;
	}

	.help-panel li {
		margin-bottom: 0.25rem;
	}

	.help-panel code {
		background: #e1ecf4;
		padding: 0.05rem 0.3rem;
		border-radius: 3px;
		font-size: 0.85em;
	}

	h4 {
		font-size: 1rem;
		margin: 1rem 0 0.5rem 0;
		color: #555;
	}

	/* Grid Layout */
	.grid-container {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(350px, 1fr));
		gap: 1.5rem;
		margin-bottom: 2rem;
	}

	@media (min-width: 1024px) {
		.grid-container {
			grid-template-columns: repeat(3, 1fr);
		}
	}

	/* Box Styling */
	.box {
		background: white;
		border: 1px solid #e0e0e0;
		border-radius: 8px;
		padding: 1.5rem;
		box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
		transition: box-shadow 0.3s ease;
	}

	.box:hover {
		box-shadow: 0 4px 8px rgba(0, 0, 0, 0.15);
	}

	.results-box {
		grid-column: 1 / -1;
	}

	/* Form Groups */
	.form-group {
		margin-bottom: 1rem;
	}

	.form-group.checkbox {
		margin-top: 1rem;
	}

	label {
		display: block;
		margin-bottom: 0.25rem;
		color: #555;
		font-weight: 500;
	}

	input[type='number'],
	input[type='file'],
	select {
		width: 100%;
		padding: 0.5rem;
		border: 1px solid #ddd;
		border-radius: 4px;
		font-size: 0.95rem;
		margin-top: 0.25rem;
	}

	input[type='checkbox'] {
		width: auto;
		margin-right: 0.5rem;
	}

	small {
		display: block;
		color: #777;
		font-size: 0.85rem;
		margin-top: 0.25rem;
		font-style: italic;
	}

	/* Buttons */
	button {
		background-color: #3498db;
		color: white;
		padding: 0.6rem 1.2rem;
		border: none;
		cursor: pointer;
		border-radius: 4px;
		font-size: 0.95rem;
		font-weight: 500;
		transition: background-color 0.2s ease;
	}

	button:hover:not(:disabled) {
		background-color: #2980b9;
	}

	button:disabled {
		background-color: #bdc3c7;
		cursor: not-allowed;
	}

	.action-btn {
		width: 100%;
		margin-bottom: 1rem;
	}

	.download-btn {
		background-color: #9b59b6;
		padding: 0.5rem 1rem;
	}

	.download-btn:hover {
		background-color: #8e44ad;
	}

	.pagination-btn {
		padding: 0.4rem 0.8rem;
		font-size: 0.9rem;
	}

	/* Calculate Section */
	.calculate-section {
		text-align: center;
		margin: 2rem 0;
	}

	/* Progress */
	.progress,
	.progress-container {
		margin: 1rem 0;
	}

	progress {
		width: 100%;
		height: 24px;
		border-radius: 4px;
	}

	progress::-webkit-progress-bar {
		background-color: #ecf0f1;
		border-radius: 4px;
	}

	progress::-webkit-progress-value {
		background-color: #3498db;
		border-radius: 4px;
	}

	/* Data Preview */
	.data-preview {
		margin-top: 1rem;
	}

	.preview-note {
		display: block;
		text-align: center;
		margin-top: 0.5rem;
		color: #888;
	}

	.placeholder-text {
		color: #999;
		text-align: center;
		padding: 2rem;
		font-style: italic;
	}

	/* Tables */
	.table-container {
		overflow-x: auto;
		margin-top: 0.5rem;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.9rem;
	}

	th,
	td {
		border: 1px solid #ddd;
		padding: 0.6rem;
		text-align: center;
	}

	th {
		background-color: #34495e;
		color: white;
		font-weight: 600;
		position: sticky;
		top: 0;
		z-index: 10;
	}

	tbody tr:nth-child(even) {
		background-color: #f8f9fa;
	}

	tbody tr:hover {
		background-color: #e8f4f8;
	}

	.preview-table {
		font-size: 0.85rem;
	}

	.preview-table th {
		background-color: #7f8c8d;
	}

	.date-cell {
		position: relative;
	}

	.date-display {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
	}

	.edit-btn {
		background: none;
		border: none;
		padding: 0.25rem;
		cursor: pointer;
		color: #3498db;
		display: inline-flex;
		align-items: center;
		transition: color 0.2s ease;
	}

	.edit-btn:hover {
		color: #2980b9;
		background-color: rgba(52, 152, 219, 0.1);
		border-radius: 3px;
	}

	.date-input {
		border: 1px solid #3498db;
		padding: 0.4rem;
		border-radius: 3px;
		font-size: 0.85rem;
		width: 100%;
		box-shadow: 0 0 0 2px rgba(52, 152, 219, 0.2);
	}

	.date-input:focus {
		outline: none;
		border-color: #2980b9;
	}

	/* Results */
	.results-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 1rem;
	}

	.results-header h3 {
		margin: 0;
		border: none;
	}

	.pagination {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 1rem;
		padding: 0.5rem 0;
	}

	.pagination-buttons {
		display: flex;
		gap: 0.5rem;
	}

	.results-table td.highlight {
		background-color: #d5f4e6;
		font-weight: 600;
	}

	/* Responsive */
	@media (max-width: 768px) {
		main {
			padding: 1rem;
		}

		h1 {
			font-size: 1.5rem;
		}

		.grid-container {
			grid-template-columns: 1fr;
		}

		.box {
			padding: 1rem;
		}

		.results-header {
			flex-direction: column;
			gap: 1rem;
			align-items: flex-start;
		}

		.pagination {
			flex-direction: column;
			gap: 0.5rem;
			align-items: stretch;
		}

		.pagination-buttons {
			justify-content: space-between;
		}
	}
</style>
