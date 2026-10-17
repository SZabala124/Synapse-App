import { flowPrograms } from "./flowData.js";

const NAME_ALIASES = {
  "analisis de los estados financieros": "analisis de estados financieros",
  "balance de masa y energia i": "balances de masa y energia i",
  "conversion y almacen de energia": "conversion y almacenamiento de energia",
  "estadisticas ciencias sociales": "estadistica de ciencias sociales i",
  "gestion cadena suministro i": "gestion de la cadena de suministro i",
  "investigacion de mercado": "investigacion de mercados",
  "lab de fluidos y calor": "laboratorio de fluidos y calor",
  "laboratorio de quimica general i": "laboratorio de quimica general",
  "proyecto de ingenieria": "proyectos de ingenieria",
  "seminario profesional 2": "seminario profesional ii",
  "vzla identidad y contexto": "venezuela identidad y contexto",
};

const DISPLAY_NAMES = {
  "formacion general electiva": "Formación General Electiva",
  "laboratorio de fluidos y calor": "Laboratorio de Fluidos y Calor",
  "venezuela identidad y contexto": "Venezuela, Identidad y Contexto",
};

export function normalizeProfessorCourseName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function courseIdentity(code, name) {
  if (code === "FGE") return "formacion general electiva";
  const normalized = normalizeProfessorCourseName(name);
  return NAME_ALIASES[normalized] ?? normalized;
}

function assignmentKey(code, name) {
  return JSON.stringify([String(code ?? "").trim(), normalizeProfessorCourseName(name)]);
}

const catalogByIdentity = new Map();
const catalogByAssignment = new Map();
const catalogByCode = new Map();

for (const program of flowPrograms) {
  for (const course of program.periods.flat()) {
    const id = courseIdentity(course.code, course.name);
    const entry = catalogByIdentity.get(id) ?? {
      id,
      code: course.code,
      name: DISPLAY_NAMES[id] ?? course.name,
      codes: [],
      careerIds: [],
      searchNames: [],
    };
    if (!entry.codes.includes(course.code)) entry.codes.push(course.code);
    if (!entry.careerIds.includes(program.id)) entry.careerIds.push(program.id);
    if (!entry.searchNames.includes(course.name)) entry.searchNames.push(course.name);
    catalogByIdentity.set(id, entry);
    catalogByAssignment.set(assignmentKey(course.code, course.name), entry);
    const matches = catalogByCode.get(course.code) ?? new Set();
    matches.add(id);
    catalogByCode.set(course.code, matches);
  }
}

for (const entry of catalogByIdentity.values()) {
  catalogByAssignment.set(assignmentKey(entry.code, entry.name), entry);
}

export const professorCourses = [...catalogByIdentity.values()]
  .sort((a, b) => a.name.localeCompare(b.name, "es"));

export function resolveProfessorCourse(code, name) {
  return catalogByAssignment.get(assignmentKey(code, name)) ?? null;
}

export function professorCoursesForCode(code) {
  return [...(catalogByCode.get(code) ?? [])].map((id) => catalogByIdentity.get(id));
}

export function professorCourseKey(course) {
  return resolveProfessorCourse(course.code, course.name)?.id
    ?? assignmentKey(course.code, course.name);
}

export function canonicalizeProfessorAssignments(assignments) {
  const unique = new Map();
  for (const assignment of assignments) {
    const course = resolveProfessorCourse(assignment.code, assignment.name);
    const key = course?.id ?? assignmentKey(assignment.code, assignment.name);
    unique.set(key, course
      ? { code: course.code, name: course.name }
      : { code: assignment.code, name: assignment.name });
  }
  return [...unique.values()];
}
