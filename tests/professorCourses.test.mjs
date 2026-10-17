import assert from "node:assert/strict";
import test from "node:test";
import { flowPrograms } from "../convex/flowData.js";
import {
  canonicalizeProfessorAssignments,
  professorCourseKey,
  professorCourses,
  professorCoursesForCode,
  resolveProfessorCourse,
} from "../convex/professorCourses.js";

test("the professor catalog has one entry per subject across code and name variants", () => {
  assert.equal(new Set(professorCourses.map((course) => course.id)).size, professorCourses.length);
  for (const [first, second] of [
    [["FBTPS04", "Pensamiento Computacional"], ["FBTSP04", "Pensamiento Computacional"]],
    [["FPTEN05", "Lab. de Fluidos y Calor"], ["FPTEN05", "Laboratorio de Fluidos y Calor"]],
    [["BPTBC07", "Bootcamp de Minería de Datos"], ["FPTBC07", "Bootcamp de Minería de Datos"]],
  ]) {
    assert.equal(resolveProfessorCourse(...first), resolveProfessorCourse(...second));
    assert.equal(professorCourseKey({ code: first[0], name: first[1] }), professorCourseKey({ code: second[0], name: second[1] }));
  }
  assert.equal(canonicalizeProfessorAssignments([
    { code: "FBTPS04", name: "Pensamiento Computacional" },
    { code: "FBTSP04", name: "Pensamiento Computacional" },
  ]).length, 1);
});

test("one professor elective entry preserves the distinct flowchart slot counts", () => {
  const elective = professorCourses.filter((course) => course.code === "FGE");
  assert.equal(elective.length, 1);
  assert.equal(elective[0].name, "Formación General Electiva");
  assert.equal(elective[0].careerIds.length, flowPrograms.length);
  assert.equal(resolveProfessorCourse("FGE", "Electiva II"), elective[0]);
  assert.equal(resolveProfessorCourse("FGE", "Formacion General Electiva"), elective[0]);
  const electiveCounts = Object.fromEntries(flowPrograms.map((program) => [
    program.id,
    program.periods.flat().filter((course) => course.code === "FGE").length,
  ]));
  assert.equal(electiveCounts.sistemas, 6);
  assert.equal(electiveCounts.civil, 5);
  assert.equal(electiveCounts.psicologia, 4);
});

test("reused course codes do not merge unrelated subjects", () => {
  const electromecanica = resolveProfessorCourse("BPTEN03", "Electromecánica");
  const redes = resolveProfessorCourse("BPTEN03", "Redes electricas I");
  assert.ok(electromecanica);
  assert.ok(redes);
  assert.notEqual(electromecanica, redes);
  assert.ok(professorCoursesForCode("BPTEN03").includes(electromecanica));
  assert.ok(professorCoursesForCode("BPTEN03").includes(redes));
});
