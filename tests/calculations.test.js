const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateMileage, dateOnly, addYearsClamped, formatDistance, renderCard, numberOrNull } = require('../leasing-mileage-card.js');

const base = {
  entity: 'sensor.test_odometer',
  vehicle_name: 'Test Car',
  contract_start: '2026-11-12',
  contract_end: '2029-11-11',
  start_km: 0,
  year_2_start_km: 12400,
  year_3_start_km: 37400,
  annual_limit_km: 25000,
  total_limit_km: 75000,
  distance_unit: 'mil',
};

const at = (date, reading = '50000', overrides = {}) => calculateMileage(
  { ...base, ...overrides },
  { state: reading },
  new Date(`${date}T12:00:00`),
);
const contractStart = new Date(2026, 10, 12, 0, 0, 0, 0);
const atElapsed = (elapsedMs, reading, overrides = {}) => calculateMileage(
  { ...base, ...overrides },
  { state: String(reading) },
  new Date(contractStart.getTime() + elapsedMs),
);

test('total odometer distance and Swedish mil display conversion', () => {
  const result = at('2029-01-01', '50000');
  assert.equal(result.totalKm, 50000);
  assert.equal(result.usedPercent, 50000 / 75000 * 100);
  assert.equal(formatDistance(12400, 'mil'), '1 240 mil');
  assert.equal(formatDistance(12400, 'km'), '12 400 km');
});

test('contract anniversaries divide all three annual periods', () => {
  const beforeStart = at('2026-11-11', '0');
  const onStart = at('2026-11-12', '0');
  const beforeSecond = at('2027-11-11', '12400');
  const onSecond = at('2027-11-12', '12400');
  const onThird = at('2028-11-12', '37400');
  assert.equal(beforeStart.activeIndex, -1);
  assert.equal(beforeStart.status, 'not-started');
  assert.equal(onStart.activeIndex, 0);
  assert.equal(beforeSecond.activeIndex, 0);
  assert.equal(onSecond.activeIndex, 1);
  assert.equal(onThird.activeIndex, 2);
  assert.equal(beforeSecond.years[0].actualKm, 12400);
  assert.equal(onSecond.years[0].completed, true);
  assert.equal(onSecond.years[1].actualKm, 0);
  assert.equal(onThird.years[1].actualKm, 25000);
});

test('missing historical baselines are never replaced with zero', () => {
  const result = at('2027-11-12', '15000', { year_2_start_km: null, year_3_start_km: null });
  assert.equal(result.years[0].status, 'missing');
  assert.equal(result.years[0].actualKm, null);
  assert.equal(result.years[1].status, 'missing');
  assert.equal(result.years[1].statusText, 'Startvärde saknas');
});

test('forecasts use elapsed contract and annual time, with seven day minimum', () => {
  const early = at('2026-11-15', '100');
  const later = at('2027-05-12', '12400');
  assert.equal(early.totalForecastKm, null);
  assert.ok(later.totalForecastKm > 74000 && later.totalForecastKm < 76000);
  assert.ok(later.years[0].forecastKm > 24000 && later.years[0].forecastKm < 26000);
  const elapsedDays = (new Date('2027-05-12T12:00:00') - contractStart) / 86400000;
  assert.equal(later.averagePerDayKm, 12400 / elapsedDays);
  assert.equal(at('2026-11-15', '76000').status, 'risk');
});

test('contract end freezes final mileage when its optional boundary is configured', () => {
  const endDay = at('2029-11-11', '81000', { contract_end_km: 80000 });
  const after = at('2029-11-12', '90000', { contract_end_km: 80000 });
  assert.equal(endDay.activeIndex, 2);
  assert.equal(after.activeIndex, 3);
  assert.equal(after.totalKm, 80000);
  assert.equal(after.years[2].actualKm, 42600);
  assert.equal(after.years[2].status, 'exceeded');
  const unavailableAfter = at('2029-11-12', 'unavailable', { contract_end_km: 80000 });
  assert.equal(unavailableAfter.totalKm, 80000);
});

test('end boundary without end odometer is marked missing rather than extrapolated', () => {
  const result = at('2029-11-12', '90000', { contract_end_km: null });
  assert.equal(result.totalKm, null);
  assert.equal(result.statusTitle, 'Slutvärde saknas');
  assert.equal(result.years[2].statusText, 'Slutvärde saknas');
});

test('unavailable, unknown, and negative odometers are handled explicitly', () => {
  assert.equal(at('2027-01-01', 'unavailable').status, 'unavailable');
  assert.equal(at('2027-01-01', 'unknown').status, 'unavailable');
  assert.ok(at('2027-01-01', 'not-a-number').errors.some((error) => error.includes('not numeric')));
  assert.ok(at('2027-01-01', '-1').errors.some((error) => error.includes('negative')));
  assert.ok(at('2027-01-01', '999', { year_2_start_km: -1 }).errors.some((error) => error.includes('cannot be negative')));
});

test('decreasing baselines and invalid dates/units are rejected', () => {
  assert.ok(at('2028-01-01', '30000', { year_3_start_km: 10000 }).errors.some((error) => error.includes('below year_2_start_km')));
  assert.ok(at('2028-01-01', '30000', { year_2_start_km: 32000, year_3_start_km: null }).years[1].invalidOdometer);
  assert.ok(at('2027-01-01', '1000', { contract_start: '2026-02-30' }).errors.length);
  assert.ok(at('2027-01-01', '1000', { distance_unit: 'miles' }).errors.some((error) => error.includes('distance_unit')));
});

test('leap-day anniversary is clamped to the last valid February day', () => {
  const leapStart = dateOnly('2024-02-29');
  assert.equal(addYearsClamped(leapStart, 1).getDate(), 28);
  assert.equal(addYearsClamped(leapStart, 1).getMonth(), 1);
});

test('card markup renders the configured vehicle, three years, and responsive breakpoints', () => {
  const config = { ...base, vehicle_name: 'Audi Q4 e-tron Sportback', vehicle_brand: 'Audi', vehicle_image: '/local/car.webp' };
  const html = renderCard(config, at('2027-05-12', '12400'));
  assert.match(html, /Audi Q4 e-tron Sportback/);
  assert.match(html, /@container\(max-width:740px\)/);
  assert.equal((html.match(/<article class="year /g) || []).length, 3);
  assert.doesNotMatch(html, /NaN|undefined/);
});

test('numeric parsing accepts finite numbers and ordinary decimal strings only', () => {
  for (const value of [false, true, '', '   ', '0x10', '0b10', 'NaN', 'Infinity', '12 km', [], {}, null, undefined, NaN, Infinity]) {
    assert.equal(numberOrNull(value), null, `expected ${JSON.stringify(value)} to be missing`);
  }
  assert.equal(numberOrNull(0), 0);
  assert.equal(numberOrNull(12.5), 12.5);
  assert.equal(numberOrNull('0'), 0);
  assert.equal(numberOrNull('  -12.50  '), -12.5);
  assert.equal(numberOrNull('+.75'), 0.75);
  const invalidStart = at('2027-01-01', '1000', { start_km: false });
  assert.match(invalidStart.errors.join(' '), /start_km must be a non-negative number/);
  assert.equal(at('2027-11-12', '15000', { year_2_start_km: false, year_3_start_km: null }).years[1].status, 'missing');
});

test('forecast waits for seven full elapsed days, including time of day', () => {
  const sevenDays = 7 * 86400000;
  assert.equal(atElapsed(sevenDays - 1, 1400).totalForecastKm, null);
  const exact = atElapsed(sevenDays, 1400);
  assert.equal(exact.totalForecastKm, 1400 * (new Date(2029, 10, 12) - contractStart) / sevenDays);
  const halfDayLater = atElapsed(sevenDays + 12 * 3600000, 1500);
  assert.equal(halfDayLater.totalForecastKm, 1500 * (new Date(2029, 10, 12) - contractStart) / (sevenDays + 12 * 3600000));
});

test('day 7, day 30, and day 90 projections use elapsed milliseconds', () => {
  const contractDuration = new Date(2029, 10, 12) - contractStart;
  for (const [days, kilometres] of [[7, 1400], [30, 6000], [90, 18000]]) {
    const result = atElapsed(days * 86400000, kilometres);
    assert.equal(result.totalForecastKm, kilometres * contractDuration / (days * 86400000));
    assert.equal(result.years[0].forecastKm, kilometres * (new Date(2027, 10, 12) - contractStart) / (days * 86400000));
  }
});

test('actual annual overage is red before a forecast is available', () => {
  const model = atElapsed(3 * 86400000, 26000);
  assert.equal(model.years[0].forecastKm, null);
  assert.equal(model.years[0].status, 'risk');
  assert.equal(model.years[0].statusText, 'Årsgränsen överskriden');
});

test('status and average-distance labels follow the configured unit', () => {
  const kmModel = atElapsed(30 * 86400000, 6000, { distance_unit: 'km' });
  const milModel = atElapsed(30 * 86400000, 6000, { distance_unit: 'mil' });
  assert.match(kmModel.statusText, /km över avtalsgränsen/);
  assert.match(milModel.statusText, /mil över avtalsgränsen/);
  const kmHtml = renderCard({ ...base, distance_unit: 'km' }, kmModel);
  const milHtml = renderCard({ ...base, distance_unit: 'mil' }, milModel);
  assert.match(kmHtml, /Genomsnitt per dag<\/label><strong>200,0 km/);
  assert.match(kmHtml, /Genomsnitt per månad<\/label><strong>6 087 km/);
  assert.match(milHtml, /Genomsnitt per dag<\/label><strong>20,0 mil/);
  assert.match(milHtml, /Genomsnitt per månad<\/label><strong>609 mil/);
});
