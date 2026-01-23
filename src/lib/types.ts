export interface PatientEvent {
	patientID: string;
	admission: Date;
	discharge: Date;
	dod: Date | null;
}

export interface IndexEntry {
	patientID: string;
	indexDate: Date;
}

export interface CalculationSettings {
	daohPeriod: number;
	calcType: 'days' | 'nights' | 'exact';
	zeroIfDead: boolean;
}

export interface DAOHResult {
	patientID: string;
	indexDate: string;
	Nadmins: number;
	dih: number;
	dd: number;
	daoh: number;
	daohPC: number;
}
