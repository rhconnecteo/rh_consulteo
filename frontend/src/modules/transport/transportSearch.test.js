import { test } from "node:test";
import assert from "node:assert/strict";
import { findTransportCars, matchingStops } from "./transportSearch.js";

const cars = [
  {id:4,code:"CAR 4",trajets:[{id:40,nom:"Ambohipo"}]},
  {id:3,code:"CAR 3",trajets:[{id:30,nom:"Ambohipo Sud"},{id:31,nom:"Anosy"}]},
  {id:9,code:"CAR 9",trajets:[{id:90,nom:"Ambohimanarina"}]}
];
test("returns every car serving a neighborhood, ignoring case and accents",()=>{
  assert.deepEqual(findTransportCars(cars," AMBOHÍPO ").map(c=>c.code),["CAR 3","CAR 4"]);
  assert.deepEqual(matchingStops(cars[1],"ambohipo").map(t=>t.id),[30]);
});
test("search by car code and no matches",()=>{
  assert.deepEqual(findTransportCars(cars,"car 9").map(c=>c.code),["CAR 9"]);
  assert.equal(findTransportCars(cars,"inexistant").length,0);
  assert.equal(findTransportCars(cars,"").length,3);
});

test("accepts car codes without spaces and neighborhood spelling with separators",()=>{
  assert.deepEqual(findTransportCars(cars,"CAR4").map(c=>c.code),["CAR 4"]);
  assert.deepEqual(findTransportCars(cars,"Ambohi-po").map(c=>c.code),["CAR 3","CAR 4"]);
});
