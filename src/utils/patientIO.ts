import {
  BLOOD_TYPES,
  FIELD_LIMITS,
  GENDERS,
  type BloodType,
  type Gender,
  type Patient,
} from '../types/clinic';
import { generateMrn } from './schedule';

export interface PatientImportRow {
  rowNumber: number;
  mrn: string;
  fullName: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  gender: Gender;
  bloodType: BloodType;
  allergies: string;
  chronicConditions: string;
  emergencyContact: string;
  address: string;
  notes: string;
  valid: boolean;
  error?: string;
}

const CSV_HEADERS = [
  'mrn',
  'fullName',
  'phone',
  'email',
  'dateOfBirth',
  'gender',
  'bloodType',
  'allergies',
  'chronicConditions',
  'emergencyContact',
  'address',
  'notes',
] as const;

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPatientsCsv(patients: Patient[]): string {
  const headerLine = CSV_HEADERS.join(',');
  const rows = patients.map((p) =>
    [
      p.mrn,
      p.fullName,
      p.phone,
      p.email,
      p.dateOfBirth,
      p.gender,
      p.bloodType,
      p.allergies,
      p.chronicConditions,
      p.emergencyContact,
      p.address,
      p.notes,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return `\uFEFF${[headerLine, ...rows].join('\r\n')}`;
}

export function buildPatientCsvTemplate(): string {
  const sampleRow = [
    'MRN-20101',
    'Elena Rostova',
    '+1 (555) 310-4488',
    'elena.rostova@example.com',
    '1990-06-15',
    'Female',
    'O+',
    'Latex sensitivity',
    'None reported',
    'Viktor Rostov · +1 (555) 310-4489',
    '42 Linden Avenue',
    'Prefers afternoon appointments',
  ]
    .map(escapeCsvCell)
    .join(',');
  return `\uFEFF${[CSV_HEADERS.join(','), sampleRow].join('\r\n')}`;
}

export function buildPatientsJson(patients: Patient[]): string {
  const payload = {
    exportedAt: new Date().toISOString(),
    recordCount: patients.length,
    patients: patients.map((p) => ({
      mrn: p.mrn,
      fullName: p.fullName,
      phone: p.phone,
      email: p.email,
      dateOfBirth: p.dateOfBirth,
      gender: p.gender,
      bloodType: p.bloodType,
      allergies: p.allergies,
      chronicConditions: p.chronicConditions,
      emergencyContact: p.emergencyContact,
      address: p.address,
      notes: p.notes,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

function normalizeGender(val: string | undefined): Gender {
  if (!val) return 'Unspecified';
  const match = GENDERS.find(
    (g) => g.toLowerCase() === val.trim().toLowerCase(),
  );
  return match || 'Unspecified';
}

function normalizeBloodType(val: string | undefined): BloodType {
  if (!val) return 'Unknown';
  const match = BLOOD_TYPES.find(
    (b) => b.toLowerCase() === val.trim().toLowerCase(),
  );
  return match || 'Unknown';
}

function normalizeRow(
  raw: Record<string, unknown>,
  rowNumber: number,
): PatientImportRow {
  const str = (key: string, max: number, fallback = ''): string => {
    const v = raw[key];
    if (typeof v !== 'string' && typeof v !== 'number') return fallback;
    return String(v).trim().slice(0, max);
  };

  const fullName = str('fullName', FIELD_LIMITS.nameMax);
  const phone = str('phone', FIELD_LIMITS.phoneMax);
  const mrnRaw = str('mrn', 32);
  const mrn = mrnRaw.length >= 3 ? mrnRaw : generateMrn();

  const errors: string[] = [];
  if (fullName.length < 2) errors.push('Full name (min 2 chars) is required');
  if (phone.length < 5) errors.push('Telephone (min 5 chars) is required');

  return {
    rowNumber,
    mrn,
    fullName,
    phone,
    email: str('email', 200),
    dateOfBirth: str('dateOfBirth', 20),
    gender: normalizeGender(str('gender', 20)),
    bloodType: normalizeBloodType(str('bloodType', 10)),
    allergies: str('allergies', FIELD_LIMITS.allergiesMax) || 'None reported',
    chronicConditions:
      str('chronicConditions', FIELD_LIMITS.chronicMax) || 'None reported',
    emergencyContact: str('emergencyContact', FIELD_LIMITS.emergencyMax),
    address: str('address', FIELD_LIMITS.addressMax),
    notes: str('notes', FIELD_LIMITS.notesMax),
    valid: errors.length === 0,
    error: errors.length > 0 ? errors.join('; ') : undefined,
  };
}

function mapCsvHeader(header: string): string {
  const normalized = header.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const map: Record<string, string> = {
    mrn: 'mrn',
    medicalrecordnumber: 'mrn',
    fullname: 'fullName',
    name: 'fullName',
    patientname: 'fullName',
    phone: 'phone',
    telephone: 'phone',
    mobile: 'phone',
    email: 'email',
    dateofbirth: 'dateOfBirth',
    dob: 'dateOfBirth',
    birthdate: 'dateOfBirth',
    gender: 'gender',
    sex: 'gender',
    bloodtype: 'bloodType',
    blood: 'bloodType',
    allergies: 'allergies',
    chronicconditions: 'chronicConditions',
    conditions: 'chronicConditions',
    emergencycontact: 'emergencyContact',
    address: 'address',
    notes: 'notes',
  };
  return map[normalized] || header.trim();
}

export function parsePatientImportFile(
  filename: string,
  content: string,
): PatientImportRow[] {
  const lower = filename.toLowerCase();

  if (lower.endsWith('.json') || content.trim().startsWith('{') || content.trim().startsWith('[')) {
    const parsed = JSON.parse(content) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          'patients' in parsed &&
          Array.isArray((parsed as { patients: unknown[] }).patients)
        ? (parsed as { patients: unknown[] }).patients
        : null;

    if (!list) {
      throw new Error('JSON must be an array of patients or an object with a "patients" array.');
    }

    return list.map((item, idx) =>
      normalizeRow(
        item && typeof item === 'object' ? (item as Record<string, unknown>) : {},
        idx + 1,
      ),
    );
  }

  const rows = parseCsvRows(content);
  if (rows.length < 2) {
    throw new Error('CSV file must include a header row and at least one patient record.');
  }

  const headers = rows[0].map(mapCsvHeader);
  return rows.slice(1).map((cells, idx) => {
    const obj: Record<string, string> = {};
    headers.forEach((key, colIdx) => {
      obj[key] = cells[colIdx] ?? '';
    });
    return normalizeRow(obj, idx + 2);
  });
}
