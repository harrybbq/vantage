// node src/lib/holiday/flights.test.mjs
import assert from 'node:assert/strict';
import { flightOn } from './flights.js';
const trip = { dest: 'Lisbon, Portugal', from: '2027-03-26', to: '2027-03-30', flight: 'LS1435, 06:55 LBA to LIS', items: [] };
assert.deepEqual(flightOn(trip, '2027-03-26'), { id: 'fly-out', kind: 'travel', time: '06:55', title: 'Fly to Lisbon' });
assert.equal(flightOn(trip, '2027-03-30').title, 'Fly home');
assert.equal(flightOn(trip, '2027-03-28'), null);
assert.equal(flightOn({ ...trip, items: [{ day: '2027-03-26', kind: 'travel' }] }, '2027-03-26'), null, 'their own plan wins');
assert.equal(flightOn({ ...trip, flight: '' }, '2027-03-26'), null);
assert.equal(flightOn({ ...trip, flight: 'BA 2147' }, '2027-03-26').time, '', 'a flight number is not a time');
assert.equal(flightOn({ ...trip, to: trip.from }, '2027-03-26'), null);
assert.equal(flightOn(null, '2027-03-26'), null);
console.log('trip flights: 8 checks passed');
