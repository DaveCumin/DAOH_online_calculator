<script lang="ts">
	interface Props {
		headers: string[];
		onConfirm: (mapping: {
			patientID: string;
			admission: string;
			discharge: string;
			dod?: string;
		}) => void;
		onCancel: () => void;
	}

	let { headers, onConfirm, onCancel }: Props = $props();

	let patientIDCol = $state('');
	let admissionCol = $state('');
	let dischargeCol = $state('');
	let dodCol = $state('');

	// Auto-detect likely columns
	$effect(() => {
		const lowerHeaders = headers.map((h) => h.toLowerCase());

		// Auto-detect patient ID
		const patientIdIdx = lowerHeaders.findIndex(
			(h) => h.includes('patient') || h.includes('ptid') || h.includes('id') || h.includes('mrn')
		);
		if (patientIdIdx >= 0) patientIDCol = headers[patientIdIdx];

		// Auto-detect admission
		const admissionIdx = lowerHeaders.findIndex(
			(h) => h.includes('admission') || h.includes('admit')
		);
		if (admissionIdx >= 0) admissionCol = headers[admissionIdx];

		// Auto-detect discharge
		const dischargeIdx = lowerHeaders.findIndex(
			(h) => h.includes('discharge') || h.includes('disch')
		);
		if (dischargeIdx >= 0) dischargeCol = headers[dischargeIdx];

		// Auto-detect DOD
		const dodIdx = lowerHeaders.findIndex(
			(h) => h.includes('dod') || h.includes('death') || h.includes('died')
		);
		if (dodIdx >= 0) dodCol = headers[dodIdx];
	});

	function handleConfirm() {
		if (!patientIDCol || !admissionCol || !dischargeCol) return;

		onConfirm({
			patientID: patientIDCol,
			admission: admissionCol,
			discharge: dischargeCol,
			dod: dodCol || undefined
		});
	}

	const isValid = $derived(patientIDCol && admissionCol && dischargeCol);
</script>

<div class="modal-backdrop">
	<div class="modal">
		<h3>Map CSV Columns</h3>
		<p class="help-text">Please map your CSV columns to the required fields:</p>

		<div class="form-group">
			<label for="patientID">
				Patient ID <span class="required">*</span>
			</label>
			<select id="patientID" bind:value={patientIDCol}>
				<option value="">-- Select Column --</option>
				{#each headers as header}
					<option value={header}>{header}</option>
				{/each}
			</select>
		</div>

		<div class="form-group">
			<label for="admission">
				Admission Date <span class="required">*</span>
			</label>
			<select id="admission" bind:value={admissionCol}>
				<option value="">-- Select Column --</option>
				{#each headers as header}
					<option value={header}>{header}</option>
				{/each}
			</select>
		</div>

		<div class="form-group">
			<label for="discharge">
				Discharge Date <span class="required">*</span>
			</label>
			<select id="discharge" bind:value={dischargeCol}>
				<option value="">-- Select Column --</option>
				{#each headers as header}
					<option value={header}>{header}</option>
				{/each}
			</select>
		</div>

		<div class="form-group">
			<label for="dod"> Date of Death (optional) </label>
			<select id="dod" bind:value={dodCol}>
				<option value="">-- Select Column --</option>
				{#each headers as header}
					<option value={header}>{header}</option>
				{/each}
			</select>
		</div>

		<div class="button-group">
			<button onclick={onCancel} class="btn-cancel">Cancel</button>
			<button onclick={handleConfirm} disabled={!isValid} class="btn-confirm">
				Confirm Mapping
			</button>
		</div>
	</div>
</div>

<style>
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

	label {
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

	button {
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
