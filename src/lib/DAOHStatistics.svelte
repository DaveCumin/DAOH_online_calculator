<script lang="ts">
	import type { DAOHResult } from '$lib/types';

	interface Props {
		results: DAOHResult[];
	}

	let { results }: Props = $props();

	// Calculate statistics
	const stats = $derived(() => {
		if (results.length === 0) return null;

		const daohValues = results.map((r) => r.daoh).sort((a, b) => a - b);
		const daohPCValues = results.map((r) => r.daohPC).sort((a, b) => a - b);

		const median = (arr: number[]) => {
			const mid = Math.floor(arr.length / 2);
			return arr.length % 2 === 0 ? (arr[mid - 1] + arr[mid]) / 2 : arr[mid];
		};

		const percentile = (arr: number[], p: number) => {
			const index = Math.ceil((p / 100) * arr.length) - 1;
			return arr[Math.max(0, index)];
		};

		const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;

		return {
			n: results.length,
			medianDays: median(daohValues),
			medianPercent: median(daohPCValues),
			meanDays: mean(daohValues),
			meanPercent: mean(daohPCValues),
			p20: percentile(daohPCValues, 20),
			p80: percentile(daohPCValues, 80),
			min: daohPCValues[0],
			max: daohPCValues[daohPCValues.length - 1]
		};
	});

	// Create histogram data
	const histogramData = $derived(() => {
		if (results.length === 0) return [];

		const bins = 10; // 10 bins for 0-100%
		const binSize = 100 / bins;
		const histogram = Array(bins).fill(0);

		results.forEach((r) => {
			const binIndex = Math.min(Math.floor(r.daohPC / binSize), bins - 1);
			histogram[binIndex]++;
		});

		return histogram.map((count, i) => ({
			range: `${i * binSize}-${(i + 1) * binSize}%`,
			count,
			percentage: (count / results.length) * 100
		}));
	});

	const maxCount = $derived(Math.max(...histogramData().map((d) => d.count), 1));
</script>

{#if stats()}
	<div class="statistics">
		<div class="stats-grid">
			<div class="stat-card">
				<div class="stat-label">N Patients</div>
				<div class="stat-value">{stats().n}</div>
			</div>

			<div class="stat-card">
				<div class="stat-label">Median DAOH</div>
				<div class="stat-value">{stats().medianDays.toFixed(1)} days</div>
				<div class="stat-sub">{stats().medianPercent.toFixed(1)}%</div>
			</div>

			<div class="stat-card">
				<div class="stat-label">Mean DAOH</div>
				<div class="stat-value">{stats().meanDays.toFixed(1)} days</div>
				<div class="stat-sub">{stats().meanPercent.toFixed(1)}%</div>
			</div>

			<div class="stat-card">
				<div class="stat-label">20th Percentile</div>
				<div class="stat-value">{stats().p20}%</div>
			</div>

			<div class="stat-card">
				<div class="stat-label">80th Percentile</div>
				<div class="stat-value">{stats().p80}%</div>
			</div>

			<div class="stat-card">
				<div class="stat-label">Range</div>
				<div class="stat-value">{stats().min}% - {stats().max}%</div>
			</div>
		</div>

		<div class="histogram">
			<h4>DAOH Distribution (%)</h4>
			<div class="chart">
				{#each histogramData() as bin}
					<div class="bar-container">
						<div
							class="bar"
							style="height: {(bin.count / maxCount) * 200}px"
							title="{bin.range}: {bin.count} patients ({bin.percentage.toFixed(1)}%)"
						>
							<span class="bar-label">{bin.count}</span>
						</div>
						<div class="bar-axis">{bin.range.split('-')[0]}</div>
					</div>
				{/each}
			</div>
		</div>
	</div>
{/if}

<style>
	.statistics {
		margin-top: 1.5rem;
	}

	.stats-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 1rem;
		margin-bottom: 2rem;
	}

	.stat-card {
		background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
		color: white;
		padding: 1rem;
		border-radius: 8px;
		text-align: center;
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
	}

	.stat-label {
		font-size: 0.85rem;
		opacity: 0.9;
		margin-bottom: 0.5rem;
		font-weight: 500;
	}

	.stat-value {
		font-size: 1.5rem;
		font-weight: 700;
	}

	.stat-sub {
		font-size: 0.9rem;
		opacity: 0.9;
		margin-top: 0.25rem;
	}

	.histogram {
		background: white;
		padding: 1.5rem;
		border-radius: 8px;
		border: 1px solid #e0e0e0;
	}

	.histogram h4 {
		margin: 0 0 1.5rem 0;
		color: #2c3e50;
		text-align: center;
		font-size: 1.1rem;
	}

	.chart {
		display: flex;
		justify-content: space-around;
		align-items: flex-end;
		height: 250px;
		padding: 1rem 0.5rem 2rem;
		gap: 0.5rem;
		position: relative;
	}

	.chart::before {
		content: '';
		position: absolute;
		bottom: 35px;
		left: 0;
		right: 0;
		height: 1px;
		background: #ddd;
	}

	.bar-container {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
	}

	.bar {
		width: 100%;
		background: linear-gradient(180deg, #3498db 0%, #2980b9 100%);
		border-radius: 4px 4px 0 0;
		transition: all 0.3s ease;
		cursor: pointer;
		display: flex;
		align-items: flex-start;
		justify-content: center;
		padding-top: 0.25rem;
		min-height: 30px;
		position: relative;
	}

	.bar:hover {
		background: linear-gradient(180deg, #5dade2 0%, #3498db 100%);
		transform: translateY(-2px);
	}

	.bar-label {
		font-size: 0.75rem;
		font-weight: 600;
		color: white;
	}

	.bar-axis {
		font-size: 0.75rem;
		color: #666;
		text-align: center;
		white-space: nowrap;
	}

	@media (max-width: 768px) {
		.stats-grid {
			grid-template-columns: repeat(2, 1fr);
		}

		.chart {
			height: 200px;
			gap: 0.25rem;
		}

		.bar-axis {
			font-size: 0.65rem;
		}
	}
</style>
